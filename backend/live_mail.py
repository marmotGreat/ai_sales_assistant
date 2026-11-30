"""Read-only 163 inbox synchronization for the private sales workspace."""
from datetime import datetime, timedelta, timezone
import hashlib
import imaplib
import json
import os
import re
import ssl
import threading
import time

from business import Invalid
from deepseek_client import ModelError
from live_config import secret
import mail_intent
import incoming_mail
import prototype_store as store
import prototype_threads as threads


_wake = threading.Event()
_lock = threading.Lock()
_worker = None
_busy = threading.Event()
BATCH = 20
POLL_SECONDS = 120
MAX_BYTES = 8_000_000
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def account():
    return os.environ.get("QUOTE_IMAP_ADDRESS", "").strip().lower()


def status(scope):
    address = account()
    with store.db() as con:
        row = con.execute("SELECT last_checked,error,messages,unseen,classification_error FROM imap_state WHERE scope=? AND account=?", (scope,address)).fetchone()
        counts = dict(con.execute("SELECT state,count(*) FROM imap_mail WHERE scope=? AND account=? GROUP BY state",
                                  (scope,address)).fetchall())
    return {"address":address, "busy":_busy.is_set(), "checked":row[0] if row else 0,"intervalSeconds":POLL_SECONDS,
            "error":" ".join(filter(None,(row[1],row[4]))) if row else "",
            "total":row[2] if row else None,"unseen":row[3] if row else None,"counts":counts}


def mailbox_entry(row, address):
    item = dict(row)
    mid = item.pop("mid")
    if item["state"] == "queued":
        item["inquiry"] = incoming_mail.mail_id(address, mid)
    return item


def messages(scope,before):
    if before is not None and (not before.isascii() or not before.isdigit() or len(before)>18):raise Invalid("无效的分页位置。")
    address = account()
    with store.db() as con:
        rows=con.execute("""SELECT rowid AS id,mid,received,state,inquiry,json_extract(content,'$.sender') AS sender,
            json_extract(content,'$.subject') AS subject FROM imap_mail WHERE scope=? AND account=? AND rowid<?
            ORDER BY rowid DESC LIMIT 31""",(scope,address,int(before) if before else 2**63-1)).fetchall()
    return {"messages":[mailbox_entry(r,address) for r in rows[:30]],"more":len(rows)>30}


def original(scope,ident):
    if not ident or not ident.isascii() or not ident.isdigit() or len(ident)>18:raise Invalid("无效的邮件编号。")
    with store.db() as con:
        row=con.execute("SELECT content,decision FROM imap_mail WHERE scope=? AND account=? AND rowid=?",(scope,account(),int(ident))).fetchone()
    if not row:raise Invalid("邮件不存在。")
    return {"body":json.loads(row[0]).get("body",""),"evidence":json.loads(row[1]).get("evidence","")}


def check_login(box, password):
    box.login(account(), password)
    if "ID" in box.capabilities:
        box.xatom("ID", '("name" "Sales Quote Assistant" "version" "1.0" "vendor" "LX Studio")')
    if box.select("INBOX", readonly=True)[0] != "OK":
        raise imaplib.IMAP4.error("INBOX unavailable")


def uid_command(box, name, *args):
    ok, data = box.uid(name, *args)
    if ok != "OK":
        raise imaplib.IMAP4.error("IMAP command failed")
    return data


def fetch_message(box, uid):
    metadata = b" ".join(v for v in uid_command(box, "FETCH", str(uid), "(UID RFC822.SIZE INTERNALDATE)") if isinstance(v, bytes))
    if not metadata.strip():
        return None  # The message was removed by the mailbox owner between SEARCH and FETCH.
    size = re.search(rb"RFC822\.SIZE (\d+)", metadata, re.I)
    if not size:
        raise imaplib.IMAP4.error("Invalid message size")
    oversized = int(size[1]) > MAX_BYTES
    parts = uid_command(box, "FETCH", str(uid), "(BODY.PEEK[HEADER])" if oversized else "(BODY.PEEK[])")
    raw = next((p[1] for p in parts if isinstance(p, tuple) and isinstance(p[1], bytes)), None)
    if raw is None:
        raise imaplib.IMAP4.error("Incomplete message")
    note = "附件或邮件超过 8 MB，请在邮箱核对原件。" if oversized else ""
    try:
        message = threads.read_mail_bytes(raw, worksheets=not oversized)
    except (Invalid, UnicodeError):
        note = "附件或邮件格式需要人工核对。"
        try:
            message = threads.read_mail_bytes(raw)
        except (Invalid, UnicodeError):
            message = {"mid":"<"+hashlib.sha256(raw).hexdigest()+"@import.local>", "sender":"", "subject":note,
                       "body":"", "reply_to":"", "refs":[], "docs":[], "sentAt":None}
    if note:message["notice"] = note
    date = imaplib.Internaldate2tuple(metadata)
    message["received"] = round(time.mktime(date)*1000) if date else store.timestamp()
    return message


def collect(scope, box):
    address = account()
    validity = box.response("UIDVALIDITY")[1]
    if not validity or not validity[0] or not validity[0].isdigit():
        raise imaplib.IMAP4.error("Missing UIDVALIDITY")
    epoch = validity[0].decode()
    with store.db() as con:
        prev = con.execute("SELECT epoch,cursor FROM imap_state WHERE scope=? AND account=?", (scope,address)).fetchone()
    if prev and prev[0] == epoch:
        cursor = prev[1]
        search = uid_command(box, "SEARCH", None, "UID", f"{cursor + 1}:*")
        uids = sorted(int(v) for v in search[0].split() if int(v)>cursor)
    else:
        next_uid = box.response("UIDNEXT")[1]
        if next_uid and next_uid[0] and next_uid[0].isdigit():
            baseline = int(next_uid[0]) - 1
        elif box.response("EXISTS")[1] == [b"0"]:
            baseline = 0
        else:
            # NetEase omits UIDNEXT. Capture the last UID before searching the initial date
            # window so that a delivery during the search is still included on the next poll.
            last = uid_command(box, "FETCH", "*", "(UID)")
            baseline = max((int(uid) for field in last if isinstance(field, bytes)
                            for uid in re.findall(rb"\bUID (\d+)\b", field, re.I)), default=0)
        since = datetime.now(timezone.utc) - timedelta(days=7)
        search = uid_command(box, "SEARCH", None, "SINCE", f"{since.day:02d}-{MONTHS[since.month-1]}-{since.year}")
        uids = sorted(int(v) for v in search[0].split())[-BATCH:]
        cursor = uids[0]-1 if uids else baseline
        with store.db() as con:
            con.execute("""INSERT INTO imap_state(scope,account,epoch,cursor) VALUES(?,?,?,?)
                ON CONFLICT(scope,account) DO UPDATE SET epoch=excluded.epoch,cursor=excluded.cursor""",(scope,address,epoch,cursor))
    for uid in uids[:BATCH]:
        message = fetch_message(box, uid)
        with store.db() as con:
            if message:
                inserted = con.execute("INSERT OR IGNORE INTO imap_mail(scope,account,mid,received,content) VALUES(?,?,?,?,?)",
                                       (scope,address,message["mid"],message["received"],store.dump(message)))
                if inserted.rowcount:
                    linked = link_existing(con,scope,message)
                    if linked:
                        con.execute("UPDATE imap_mail SET state=?,inquiry=?,content=? WHERE scope=? AND account=? AND mid=?",
                                    (*linked,incoming_mail.message_summary(message),scope,address,message["mid"]))
            con.execute("UPDATE imap_state SET cursor=? WHERE scope=? AND account=? AND epoch=?",(uid,scope,address,epoch))
    ok,data=box.status("INBOX","(MESSAGES UNSEEN)")
    if ok=="OK" and data and isinstance(data[0],bytes):
        counts=dict((k,int(v)) for k,v in re.findall(rb"(MESSAGES|UNSEEN) (\d+)",data[0]))
        with store.db() as con:
            con.execute("UPDATE imap_state SET messages=?,unseen=? WHERE scope=? AND account=?",
                        (counts.get(b"MESSAGES"),counts.get(b"UNSEEN"),scope,address))
    return len(uids) > BATCH


def link_existing(con, scope, message):
    parents = list(reversed(threads.headers(message["reply_to"]))) or list(reversed(message["refs"]))
    for parent in parents:
        linked = con.execute("""SELECT id,payload FROM supplier_deliveries WHERE scope=? AND state='sent' AND id=?
            UNION ALL SELECT s.id,s.payload FROM imap_mail m JOIN supplier_deliveries s ON s.scope=m.scope AND s.id=m.inquiry
            WHERE m.scope=? AND m.state='supplier' AND m.mid=?""", (scope,parent,scope,parent)).fetchone()
        if linked:
            delivery = json.loads(linked["payload"])
            if delivery["to"].casefold() != message["sender"].casefold():return None
            reply = {"id":message["mid"], "sender":message["sender"], "subject":message["subject"],
                     "body":message["body"], "receivedAt":message["received"], "answers":{}}
            if not any(r["id"] == reply["id"] for r in delivery["replies"]):
                delivery["replies"].append(reply)
                con.execute("UPDATE supplier_deliveries SET payload=? WHERE scope=? AND id=?", (store.dump(delivery),scope,linked["id"]))
                store.event(con,scope,delivery["inquiry"],"supplierReply",parent,message["subject"],message["sender"])
            return "supplier", linked["id"]
        customer = con.execute("""SELECT p.inquiry,r.sender FROM mail_items p JOIN mail_items r ON r.scope=p.scope AND
            r.inquiry=p.inquiry AND r.kind='original' WHERE p.scope=? AND p.mid=?""", (scope,parent)).fetchone()
        if customer and customer["sender"].casefold() == message["sender"].casefold():
            threads.put(con,scope,message["mid"],customer["inquiry"],"in","reply",message["sender"],message["subject"],message["body"],
                        stamp=message["received"],reply_to=message["reply_to"],refs=message["refs"],parent=parent,method="IMAP",docs=message["docs"])
            store.event(con,scope,customer["inquiry"],"receive",parent,message["subject"],message["sender"])
            return "reply", customer["inquiry"]
    return None


def classify_one(scope, address, row):
    m = json.loads(row["content"])
    key = (scope,address,m["mid"])
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        if not con.execute("SELECT 1 FROM imap_mail WHERE scope=? AND account=? AND mid=? AND state='queued'", key).fetchone():
            return
        linked = link_existing(con,scope,m)
        if linked:
            con.execute("UPDATE imap_mail SET state=?,inquiry=?,content=? WHERE scope=? AND account=? AND mid=?",
                        (*linked,incoming_mail.message_summary(m),*key))
            return
    result = (mail_intent.decision("review","attachment",engine="manual") if m.get("notice")
              else mail_intent.classify_deepseek(m["subject"],m["body"]))
    state = result["kind"]
    result["processed"]=store.timestamp()
    ident = ""
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        # The operator can file a queued email while the classifier is running.
        if not con.execute("SELECT 1 FROM imap_mail WHERE scope=? AND account=? AND mid=? AND state='queued'", key).fetchone():
            return
        if result.get("engine") == "deepseek":
            store.event(con,scope,incoming_mail.mail_id(address,m["mid"]),"aiClassify",m["subject"],state,"DeepSeek")
        if state != "other":
            item = incoming_mail.inquiry(address, m)
            ident = item["id"]
            item.update(readStarted=store.timestamp(), triage=result)
            incoming_mail.store_imap_inquiry(con, scope, m, item)
        con.execute("UPDATE imap_mail SET state=?,inquiry=?,decision=?,content=? WHERE scope=? AND account=? AND mid=?",
                    (state,ident,store.dump(result),incoming_mail.message_summary(m),*key))


def record_poll(scope, failure):
    with store.db() as con:
        con.execute("""INSERT INTO imap_state(scope,account,epoch,cursor,last_checked,error) VALUES(?,?,'',0,?,?)
            ON CONFLICT(scope,account) DO UPDATE SET last_checked=excluded.last_checked,error=excluded.error""",
                    (scope,account(),store.timestamp(),failure))


def receive(scope):
    failure = ""
    more = False
    try:
        with imaplib.IMAP4_SSL("imap.163.com", 993, ssl_context=ssl.create_default_context(), timeout=18) as box:
            check_login(box,secret("QUOTE_IMAP_PASSWORD"))
            more = collect(scope,box)
    except (OSError, imaplib.IMAP4.error, ValueError):
        failure = "163 收件失败，请检查 IMAP 授权、服务器网络及 993 端口。"
    record_poll(scope, failure)
    return more


def classification_error(scope, failure):
    with store.db() as con:
        con.execute("UPDATE imap_state SET classification_error=? WHERE scope=? AND account=?", (failure, scope, account()))


def classify_pending(scope):
    address = account()
    failure = ""
    with store.db() as con:
        pending = con.execute("SELECT content FROM imap_mail WHERE scope=? AND account=? AND state='queued' ORDER BY received,mid LIMIT ?",
                              (scope,address,BATCH+1)).fetchall()
    for row in pending[:BATCH]:
        try:
            classify_one(scope,address,row)
        except ModelError as exc:
            failure = str(exc)
            break
    classification_error(scope, failure)
    return len(pending)>BATCH and not failure


def sync(scope):
    more_mail = receive(scope)
    more_pending = classify_pending(scope)
    return more_mail or more_pending


def classification_loop(scope, ready):
    while True:
        ready.wait()
        ready.clear()
        try:
            while classify_pending(scope):
                pass
        except Exception:
            classification_error(scope, "邮件识别暂未完成，将在下次收件后重试。")


def worker_loop(scope):
    ready = threading.Event()
    threading.Thread(target=classification_loop,args=(scope,ready),name="inbox-classification",daemon=True).start()
    while True:
        _wake.clear()
        _busy.set()
        started = time.monotonic()
        try:
            more = receive(scope)
        except Exception:
            more = False
            record_poll(scope,"收件未完成，将在下次检查时重试。")
        finally:
            _busy.clear()
            ready.set()
        _wake.wait(1 if more else max(0, POLL_SECONDS - (time.monotonic() - started)))


def start(scope):
    global _worker
    if not account() or not secret("QUOTE_IMAP_PASSWORD"):
        raise Invalid("请在服务端配置 163 邮箱和 IMAP 授权码。")
    with _lock:
        if _worker and _worker.is_alive():
            if not _busy.is_set():_wake.set()
        else:
            _worker = threading.Thread(target=worker_loop,args=(scope,),name="163-inbox",daemon=True)
            _worker.start()
