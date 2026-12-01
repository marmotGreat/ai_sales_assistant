"""Read-only inbox synchronization for the private sales workspace."""
from datetime import datetime, timedelta, timezone
import hashlib
import imaplib
import json
import re
import ssl
import threading
import time

from business import Invalid
from deepseek_client import ModelError
from live_config import secret
from mail_providers import NETEASE, ZOHO_CN, active_provider
import mail_extraction
import supplier_reply_ai
import incoming_mail
import prototype_store as store
import prototype_threads as threads


_wake = threading.Event()
_lock = threading.Lock()
_worker = None
_busy = threading.Event()
BATCH = 20
RECOGNITION_WINDOW_MS = 3000
POLL_SECONDS = 10
MAX_BYTES = 8_000_000
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()


def account():
    return active_provider().address


def status(scope):
    address = account()
    with store.db() as con:
        row = con.execute("SELECT last_checked,error,messages,unseen,classification_error FROM imap_state WHERE scope=? AND account=?", (scope,address)).fetchone()
        counts = dict(con.execute("SELECT state,count(*) FROM imap_mail WHERE scope=? AND account=? GROUP BY state",
                                  (scope,address)).fetchall())
        recognized_replies = con.execute("""SELECT count(*) FROM imap_mail WHERE scope=? AND account=?
            AND state IN ('reply','supplier') AND json_type(decision,'$.durationMs')='integer'""",(scope,address)).fetchone()[0]
    return {"recognizedReplies":recognized_replies,"address":address, "busy":_busy.is_set(), "checked":row[0] if row else 0,"intervalSeconds":POLL_SECONDS,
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
            json_extract(content,'$.subject') AS subject, json_extract(decision,'$.durationMs') AS durationMs,
            json_extract(decision,'$.count') AS itemCount FROM imap_mail WHERE scope=? AND account=? AND rowid<?
            ORDER BY rowid DESC LIMIT 31""",(scope,address,int(before) if before else 2**63-1)).fetchall()
    return {"messages":[mailbox_entry(r,address) for r in rows[:30]],"more":len(rows)>30}


def original(scope,ident):
    if not ident or not ident.isascii() or not ident.isdigit() or len(ident)>18:raise Invalid("无效的邮件编号。")
    with store.db() as con:
        row=con.execute("SELECT content,decision FROM imap_mail WHERE scope=? AND account=? AND rowid=?",(scope,account(),int(ident))).fetchone()
    if not row:raise Invalid("邮件不存在。")
    content = json.loads(row[0])
    return {"body":content.get("body",""),"evidence":json.loads(row[1]).get("evidence",""),
            "extracted":content.get("extracted",[])}


def check_login(box, password):
    box.login(account(), password)
    if active_provider() == NETEASE and "ID" in box.capabilities:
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


def collect(scope, box, on_arrival=None):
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
                inserted = con.execute("""INSERT OR IGNORE INTO imap_mail(scope,account,mid,received,content,decision)
                    VALUES(?,?,?,?,?,?)""", (scope,address,message["mid"],message["received"],store.dump(message),
                                             store.dump({"queuedAt":store.timestamp()}))).rowcount
            con.execute("UPDATE imap_state SET cursor=? WHERE scope=? AND account=? AND epoch=?",(uid,scope,address,epoch))
        if message and inserted and on_arrival:
            on_arrival()
    ok,data=box.status("INBOX","(MESSAGES UNSEEN)")
    if ok=="OK" and data and isinstance(data[0],bytes):
        counts=dict((k,int(v)) for k,v in re.findall(rb"(MESSAGES|UNSEEN) (\d+)",data[0]))
        with store.db() as con:
            con.execute("UPDATE imap_state SET messages=?,unseen=? WHERE scope=? AND account=?",
                        (counts.get(b"MESSAGES"),counts.get(b"UNSEEN"),scope,address))
    return len(uids) > BATCH


def link_existing(con, scope, message, *, supplier_only=False):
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
        if supplier_only:
            continue
        customer = con.execute("""SELECT p.inquiry,r.sender FROM mail_items p JOIN mail_items r ON r.scope=p.scope AND
            r.inquiry=p.inquiry AND r.kind='original' WHERE p.scope=? AND p.mid=?""", (scope,parent)).fetchone()
        if customer and customer["sender"].casefold() == message["sender"].casefold():
            threads.put(con,scope,message["mid"],customer["inquiry"],"in","reply",message["sender"],message["subject"],message["body"],
                        stamp=message["received"],reply_to=message["reply_to"],refs=message["refs"],parent=parent,method="IMAP",docs=message["docs"])
            store.event(con,scope,customer["inquiry"],"receive",parent,message["subject"],message["sender"])
            return "reply", customer["inquiry"]
    return None


def extract_one(scope, address, row):
    message = json.loads(row["content"])
    key = (scope,address,message["mid"])
    if message.get("reply_to") or message.get("refs"):
        with store.db() as con:
            con.execute("BEGIN IMMEDIATE")
            queued = con.execute("SELECT 1 FROM imap_mail WHERE scope=? AND account=? AND mid=? AND state='queued' AND inquiry=''", key).fetchone()
            if queued:
                supplier = link_existing(con, scope, message, supplier_only=True)
                if supplier:
                    con.execute("UPDATE imap_mail SET state='supplier',inquiry=?,decision=? WHERE scope=? AND account=? AND mid=?",
                                (supplier[1], store.dump({"mode":"supplier-reply","processed":store.timestamp()}), *key))
                    return
    now = store.timestamp()
    lease = now+120000
    with store.db() as con:
        claimed = con.execute("""UPDATE imap_mail SET decision=json_set(decision,'$.leaseUntil',?)
            WHERE scope=? AND account=? AND mid=? AND state='queued' AND coalesce(json_extract(decision,'$.leaseUntil'),0)<=?
            AND coalesce(json_extract(decision,'$.retryAfter'),0)<=?
            RETURNING json_extract(decision,'$.queuedAt') AS queued""", (lease,*key,now,now)).fetchone()
        if claimed is None:
            return
    try:
        item = mail_extraction.extract(address, message)
    except ModelError as exc:
        with store.db() as con:
            con.execute("""UPDATE imap_mail SET decision=json_set(decision,'$.leaseUntil',0,'$.retryAfter',?,'$.error',?)
                WHERE scope=? AND account=? AND mid=? AND state='queued' AND json_extract(decision,'$.leaseUntil')=?""",
                (store.timestamp()+30000,str(exc),*key,lease))
        return
    recognition = item["recognition"]
    # Count extraction time toward the visible inbox transition. Do not hold a DB lock.
    if claimed["queued"] is not None:
        remaining = claimed["queued"] + RECOGNITION_WINDOW_MS - store.timestamp()
        if remaining > 0:
            time.sleep(min(remaining, RECOGNITION_WINDOW_MS) / 1000)
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        pending = con.execute("""SELECT inquiry,json_extract(decision,'$.queuedAt') AS queued FROM imap_mail
            WHERE scope=? AND account=? AND mid=? AND state='queued' AND json_extract(decision,'$.leaseUntil')=?""", (*key,lease)).fetchone()
        if not pending:
            return
        message["docs"] = item["docs"][1:]
        linked = None if pending["inquiry"] else link_existing(con,scope,message)
        state, ident = linked or ("extracted",item["id"])
        if not linked:
            if pending["inquiry"]:
                con.execute("UPDATE intakes SET payload=? WHERE scope=? AND id=?", (store.dump(item),scope,ident))
                con.execute("UPDATE mail_items SET docs=? WHERE scope=? AND mid=?", (store.dump(message["docs"]),scope,message["mid"]))
            else:
                incoming_mail.store_imap_inquiry(con,scope,message,item)
        decision = dict(recognition, mode="direct", queuedAt=pending["queued"])
        summary = {field:message[field] for field in ("sender","subject","body")}
        if linked:
            summary["extracted"] = [e for doc in item["docs"] for e in doc["extracted"]]
        con.execute("UPDATE imap_mail SET state=?,inquiry=?,decision=?,content=? WHERE scope=? AND account=? AND mid=?",
                    (state,ident,store.dump(decision),store.dump(summary),*key))
        store.event(con,scope,item["id"],"aiExtract","",str(recognition["count"]),recognition["engine"])


def record_poll(scope, failure):
    with store.db() as con:
        con.execute("""INSERT INTO imap_state(scope,account,epoch,cursor,last_checked,error) VALUES(?,?,'',0,?,?)
            ON CONFLICT(scope,account) DO UPDATE SET last_checked=excluded.last_checked,error=excluded.error""",
                    (scope,account(),store.timestamp(),failure))


def receive(scope, on_arrival=None):
    failure = ""
    more = False
    try:
        provider = active_provider()
        password = secret(provider.password_key)
        if not password or not provider.address:
            raise ValueError("Mailbox credentials are missing.")
        with imaplib.IMAP4_SSL(provider.imap_host, 993, ssl_context=ssl.create_default_context(), timeout=18) as box:
            check_login(box, password)
            more = collect(scope,box,on_arrival)
    except (OSError, imaplib.IMAP4.error, ValueError) as exc:
        if active_provider() == ZOHO_CN and "yet to enable imap" in str(exc).lower():
            failure = "Zoho 尚未启用 IMAP。请在网页邮箱设置的「邮件账户」中开启 IMAP 访问。"
        else:
            failure = "收件失败，请检查邮箱的 IMAP 授权、服务器网络及 993 端口。"
    record_poll(scope, failure)
    return more


def extract_pending(scope):
    address = account()
    now = store.timestamp()
    with store.db() as con:
        pending = con.execute("""SELECT content FROM imap_mail WHERE scope=? AND account=? AND state='queued'
            AND coalesce(json_extract(decision,'$.leaseUntil'),0)<=? AND coalesce(json_extract(decision,'$.retryAfter'),0)<=?
            ORDER BY received,rowid LIMIT ?""",(scope,address,now,now,BATCH+1)).fetchall()
    for row in pending[:BATCH]:
        extract_one(scope,address,row)
    with store.db() as con:
        con.execute("""UPDATE imap_state SET classification_error=coalesce((SELECT json_extract(decision,'$.error')
            FROM imap_mail WHERE scope=? AND account=? AND state='queued' AND json_extract(decision,'$.error') IS NOT NULL
            LIMIT 1),'') WHERE scope=? AND account=?""", (scope,address,scope,address))
    more_supplier = supplier_reply_ai.process_pending(scope, address, BATCH)
    return len(pending)>BATCH or more_supplier


def sync(scope):
    more_mail = receive(scope)
    more_pending = extract_pending(scope)
    return more_mail or more_pending


def extraction_loop(scope, ready):
    while True:
        ready.wait()
        ready.clear()
        try:
            while extract_pending(scope):
                pass
        except Exception:
            with store.db() as con:
                con.execute("UPDATE imap_state SET classification_error=? WHERE scope=? AND account=?",
                            ("邮件提取暂未完成，将在下次收件后重试。",scope,account()))


def worker_loop(scope):
    ready = threading.Event()
    ready.set()
    threading.Thread(target=extraction_loop,args=(scope,ready),name="inbox-extraction",daemon=True).start()
    while True:
        _wake.clear()
        _busy.set()
        started = time.monotonic()
        try:
            more = receive(scope,ready.set)
        except Exception:
            more = False
            record_poll(scope,"收件未完成，将在下次检查时重试。")
        finally:
            _busy.clear()
            ready.set()
        with store.db() as con:
            poll = con.execute("SELECT error FROM imap_state WHERE scope=? AND account=?", (scope, account())).fetchone()
        interval = 120 if poll and poll[0] else POLL_SECONDS
        _wake.wait(1 if more else max(0, interval - (time.monotonic() - started)))


def start(scope):
    global _worker
    provider = active_provider()
    if not provider.address or not secret(provider.password_key):
        raise Invalid("请在服务端配置收件邮箱和应用密码。")
    with _lock:
        if _worker and _worker.is_alive():
            if not _busy.is_set():_wake.set()
        else:
            _worker = threading.Thread(target=worker_loop,args=(scope,),name="sales-inbox",daemon=True)
            _worker.start()
