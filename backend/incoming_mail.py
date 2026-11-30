"""Projectless mail from the inbox queue and unthreaded .eml imports."""
import hashlib
import json
import time

from prototype_intake import detect_language
import prototype_store as store
import prototype_threads as threads


def mail_id(account, mid):
    prefix = "U-M" if account else "U-E"
    digest = hashlib.sha256((account + "\0" + mid).encode()).hexdigest()
    return prefix + digest[:24]


def message_summary(message):
    return store.dump({field: message[field] for field in ("sender", "subject", "body")})


def inquiry(account, message):
    sender = message["sender"]
    text = message["body"] or message["subject"] or message.get("notice", "")
    lang = detect_language(text)
    stamp = message["received"]
    attachments = message["docs"]
    return {"id": mail_id(account, message["mid"]), "project": "", "client": sender, "owner": "Alex Morgan",
            "sender": sender, "initials": sender[:2].upper(), "lang": lang, "subject": message["subject"] or "（无主题）",
            "qty": 0, "attachments": len(attachments), "created": stamp, "notice": message.get("notice", ""),
            "time": time.strftime("%H:%M", time.localtime(stamp / 1000)),
            "docs": [{"kind": "text", "name": "", "lang": lang, "text": text}, *attachments]}


def pending(con, scope, ident=None):
    """Use the same identifier before classification, after classification and after filing."""
    if ident is None or ident.startswith("U-E"):
        for row in con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry IS NULL", (scope,)):
            if ident is None or mail_id("", row["mid"]) == ident:
                message = {**dict(row), "docs": json.loads(row["docs"]), "received": row["stamp"]}
                yield "", message, inquiry("", message)
    if ident is None or ident.startswith("U-M"):
        for row in con.execute("SELECT account,mid,content FROM imap_mail WHERE scope=? AND state='queued'", (scope,)):
            if ident is None or mail_id(row["account"], row["mid"]) == ident:
                message = json.loads(row["content"])
                yield row["account"], message, inquiry(row["account"], message)


def store_imap_inquiry(con, scope, message, item):
    con.execute("INSERT INTO intakes VALUES(?,?,?)", (scope, item["id"], store.dump(item)))
    threads.put(con, scope, message["mid"], item["id"], "in", "original", message["sender"], item["subject"],
                message["body"], stamp=message["received"], reply_to=message["reply_to"], refs=message["refs"],
                method="IMAP", docs=message["docs"])
    store.event(con, scope, item["id"], "receive", "", item["subject"], message["sender"])


def file_pending(con, scope, ident):
    selected = next(pending(con, scope, ident), None)
    if not selected:
        return False
    account, message, item = selected
    if account:
        store_imap_inquiry(con, scope, message, item)
        con.execute("UPDATE imap_mail SET state='inquiry',inquiry=?,content=? WHERE scope=? AND account=? AND mid=?",
                    (ident, message_summary(message), scope, account, message["mid"]))
    else:
        con.execute("INSERT INTO intakes VALUES(?,?,?)", (scope, ident, store.dump(item)))
        con.execute("UPDATE mail_items SET inquiry=?,kind='original',method='manual' WHERE scope=? AND mid=?",
                    (ident, scope, message["mid"]))
    return True
