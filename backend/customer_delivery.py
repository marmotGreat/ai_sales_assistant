"""Deliver an approved customer reply, retaining an uncertain SMTP result for reconciliation."""
from email import policy
from email.parser import BytesParser
import hashlib
import json
import re
import smtplib
from flask import abort

from business import Invalid
from quote_pdf import render_quote
import prototype_store as store
import prototype_threads as mail
import supplier_delivery as smtp


def finish(con, scope, key, envelope, raw):
    m = envelope
    if m["snapshot"]:
        con.execute("INSERT INTO quote_mail_files VALUES(?,?,?)",(scope,m["mid"],raw))
    mail.put(con,scope,m["mid"],m["inquiry"],"out",m["kind"],m["sender"],m["subject"],m["body"],
             reply_to=m["parent"],refs=m["refs"],parent=m["parent"],method="SMTP",
             quote_id=m["snapshot"]["id"] if m["snapshot"] else "",snapshot=m["snapshot"])
    store.event(con,scope,m["inquiry"],"send" if m["snapshot"] else "message",m["parent"],m["subject"],m["sender"])
    con.execute("DELETE FROM customer_outbox WHERE scope=? AND id=?",(scope,key))
    return mail.view(con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,m["mid"])).fetchone())


def send(scope,p,kind):
    sender=p.get("from") if kind=="quote" else None
    box=smtp.account(scope,use_configured=bool(sender))
    if not box:abort(409,description="请先连接公司发件邮箱。")
    if sender is not None and (not isinstance(sender,str) or sender.casefold()!=box.address.casefold()):
        abort(409,description="发件邮箱已变更，请核对后再发送。")
    key=mail.quote_details(p)["id"] if kind=="quote" else p.get("requestId")
    if not isinstance(key,str) or not re.fullmatch(r"[a-zA-Z0-9-]{3,100}",key):
        raise Invalid("邮件发送标识无效。")
    text=p.get("body")
    if not isinstance(text,str) or not text.strip() or len(text)>60000:
        raise Invalid("请核对邮件正文。")
    ident=p.get("inquiry")
    mid="<"+hashlib.sha256((scope+"|"+kind+"|"+key).encode()).hexdigest()[:36]+"@"+box.address.rsplit("@",1)[1]+">"
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        root=mail.ensure_root(con,scope,ident)
        if not con.execute("SELECT 1 FROM assignments WHERE scope=? AND inquiry=?",(scope,ident)).fetchone():
            abort(409,description="请先将来信归入项目。")
        old=con.execute("SELECT * FROM mail_items WHERE scope=? AND (mid=? OR (quote_id!='' AND quote_id=?))",
                        (scope,mid,key if kind=="quote" else "")).fetchone()
        if old:
            if old["inquiry"]!=ident:abort(409)
            return mail.view(old)
        if con.execute("SELECT 1 FROM customer_outbox WHERE scope=? AND id=?",(scope,key)).fetchone():
            abort(409,description="邮件正在发送或等待核实投递结果。")
        if p.get("parent"):
            parent=con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND mid=?",(scope,ident,p["parent"])).fetchone()
        else:
            parent=con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND direction='in' ORDER BY stamp DESC,rowid DESC LIMIT 1",(scope,ident)).fetchone()
        if not parent:abort(404)
        if kind=="quote":
            parent,to=mail.quotation_target(con,scope,root,p,box.address)
            to=smtp.address(to)
        else:
            to=smtp.address(p.get("to") or (parent["sender"] if parent["direction"]=="in" else root["sender"]))
        stamp=store.timestamp()
        snapshot=None
        if kind=="quote":
            snapshot=mail.quote_snapshot(con,scope,root,p["quote"],p.get("job"))
            snapshot["recipient"]=to
            snapshot["version"]=1+con.execute("""SELECT coalesce(max(v),0) FROM (
                SELECT json_extract(snapshot,'$.version') AS v FROM mail_items WHERE scope=? AND inquiry=? AND kind='quote'
                UNION ALL SELECT json_extract(envelope,'$.snapshot.version') AS v FROM customer_outbox WHERE scope=? AND inquiry=?)""",
                                               (scope,ident,scope,ident)).fetchone()[0]
        subject="Re: "+root["subject"]
        refs=[*json.loads(parent["refs"]),parent["mid"]]
        raw=mail.quote_mime(subject,text,parent,root,mid,refs,stamp,snapshot,render_quote(snapshot) if snapshot else None,sender=box.address,recipient=to)
        envelope={"mid":mid,"inquiry":ident,"kind":kind,"sender":box.address,"to":to,"subject":subject,"body":text,
                  "parent":parent["mid"],"refs":refs,"snapshot":snapshot}
        con.execute("INSERT INTO customer_outbox VALUES(?,?,?,?,?,?,?)",(scope,key,ident,stamp,"sending",store.dump(envelope),raw))
    transferring=False
    try:
        with smtp.connection(box) as client:
            transferring=True
            client.send_message(BytesParser(policy=policy.default).parsebytes(raw))
    except (OSError,smtplib.SMTPException,UnicodeError,ValueError) as exc:
        uncertain=transferring and isinstance(exc,(OSError,smtplib.SMTPServerDisconnected)) and not isinstance(exc,(smtplib.SMTPResponseException,smtplib.SMTPRecipientsRefused,smtplib.SMTPNotSupportedError))
        with store.db() as con:
            if uncertain:con.execute("UPDATE customer_outbox SET state='uncertain' WHERE scope=? AND id=?",(scope,key))
            else:con.execute("DELETE FROM customer_outbox WHERE scope=? AND id=?",(scope,key))
        abort(502,description="连接中断，请核对邮件投递结果。" if uncertain else smtp.transport_error(exc))
    with store.db() as con:
        return finish(con,scope,key,envelope,raw)


def resolve(scope,p):
    key,accepted=p.get("id"),p.get("accepted")
    if not isinstance(key,str) or type(accepted) is not bool:raise Invalid("请核实邮件投递结果。")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        row=con.execute("SELECT * FROM customer_outbox WHERE scope=? AND id=?",(scope,key)).fetchone()
        if not row or (row["state"]=="sending" and row["started"]>store.timestamp()-300000):abort(409)
        if accepted:return finish(con,scope,key,json.loads(row["envelope"]),row["mime"])
        con.execute("DELETE FROM customer_outbox WHERE scope=? AND id=?",(scope,key))
        return {"ok":True}
