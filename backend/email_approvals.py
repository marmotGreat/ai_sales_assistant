"""Shared email drafts awaiting an explicit employee send decision."""
import hashlib
import json
import re
import secrets

from flask import abort
from business import Invalid
import customer_delivery
import desk_records
import prototype_store as store
import prototype_threads as mail
import supplier_delivery as supplier


def pending(scope):
    with store.db() as con:
        rows = con.execute("SELECT id,revision,payload FROM email_approvals WHERE scope=? ORDER BY created", (scope,))
        return [dict(id=r["id"], revision=r["revision"], **json.loads(r["payload"])["preview"]) for r in rows]


def submit(scope, request):
    kind, data = request.get("kind"), request.get("draft")
    if kind not in ("supplier", "quote", "question") or not isinstance(data, dict):
        raise Invalid("Choose an email draft.")
    to = supplier.address(data.get("to"))
    body, inquiry = data.get("body"), data.get("inquiry")
    if not isinstance(body, str) or not body.strip() or len(body)>60000 or not isinstance(inquiry, str):
        raise Invalid("Check the inquiry and email body.")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        root = mail.ensure_root(con, scope, inquiry)
        subject = "Re: " + root["subject"]
        preview = dict(kind=kind, to=to, body=body)
        if kind == "supplier":
            subject = data.get("subject")
            if not isinstance(subject,str) or not subject.strip() or len(subject)>200 or any(c in subject for c in "\r\n\0"):
                raise Invalid("Check the subject.")
            lines = supplier.verified_lines(con, scope, data, data.get("manufacturer"))
            key = [data["manufacturer"], sorted(l["product"] for l in lines)]
        elif kind == "quote":
            quote = mail.quote_details(data)
            _, to = mail.quotation_target(con, scope, root, data, data.get("from"))
            snapshot = mail.quote_snapshot(con, scope, root, quote, data.get("job"))
            preview.update(quoteId=quote["id"], total=snapshot["total"],
                           rows=[{k:r[k] for k in ("product","qty","unit")} for r in snapshot["rows"]])
            key = quote["id"]
        else:
            key = data.get("requestId")
            if not isinstance(key,str) or not re.fullmatch(r"[a-zA-Z0-9-]{3,100}",key):
                raise Invalid("Invalid message identifier.")
        preview.update(subject=subject,to=to)
        ident = hashlib.sha256(store.dump([kind,inquiry,key]).encode()).hexdigest()
        encoded = store.dump(dict(preview=preview,draft=data))
        existing = con.execute("SELECT * FROM email_approvals WHERE scope=? AND id=?",(scope,ident)).fetchone()
        if existing and existing["payload"] == encoded:
            return {"id":ident}
        if existing and existing["lease"] > store.timestamp():
            abort(409,description="An employee is processing this draft.")
        version = secrets.token_hex(16)
        con.execute("""INSERT INTO email_approvals(scope,id,revision,created,payload) VALUES(?,?,?,?,?)
            ON CONFLICT(scope,id) DO UPDATE SET revision=excluded.revision,created=excluded.created,lease=0,payload=excluded.payload""",
            (scope,ident,version,store.timestamp(),encoded))
        store.event(con,scope,inquiry,"emailSubmitted","",subject,"Demo")
    return {"id":ident}


def resolve(scope, request, *, send):
    ident, revision = request.get("id"),request.get("revision")
    if not isinstance(ident,str) or not isinstance(revision,str):
        raise Invalid("Choose a pending draft.")
    now = store.timestamp()
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT payload,lease FROM email_approvals WHERE scope=? AND id=? AND revision=?",
                          (scope,ident,revision)).fetchone()
        if not row or row["lease"]>now:
            abort(409, description="This draft changed or is being sent. Refresh and review it again.")
        record=json.loads(row["payload"])
        data=record["draft"]
        if not send:
            con.execute("DELETE FROM email_approvals WHERE scope=? AND id=?", (scope,ident))
            store.event(con,scope,data["inquiry"],"emailDeclined","",record["preview"]["subject"],"Employee")
            return {"ok":True}
        if record["preview"]["kind"]=="quote":
            for line in store.check_snapshot(con,scope,data["job"])["rows"]:
                stock=con.execute("SELECT changed FROM inventory WHERE scope=? AND product=?",(scope,line["product"])).fetchone()
                if not stock or stock["changed"]!=line.get("changed"):
                    abort(409,description="Price or stock changed. Recheck the quotation and submit it again.")
        lease=now+180000
        con.execute("UPDATE email_approvals SET lease=? WHERE scope=? AND id=?", (lease,scope,ident))
    kind=record["preview"]["kind"]
    try:
        # Existing transports revalidate the request and track ambiguous SMTP results.
        if kind=="supplier":
            supplier.send(scope,data)
        else:
            message=customer_delivery.send(scope,data,kind)
    except Exception:
        with store.db() as con:
            con.execute("UPDATE email_approvals SET lease=0 WHERE scope=? AND id=? AND revision=? AND lease=?",
                        (scope,ident,revision,lease))
        raise
    with store.db() as con:
        con.execute("DELETE FROM email_approvals WHERE scope=? AND id=? AND revision=? AND lease=?",
                    (scope,ident,revision,lease))
        if kind=="quote":
            saved=desk_records.snapshot(con,scope)
            snapshot=message["snapshot"]
            quote=saved["records"].get("quotes",{}).get(snapshot["id"])
            if quote:
                quote.update(sent=True, needsCheck=False, sentAt=message["stamp"], sentMethod=message["method"],
                             outgoing=message["body"], recipient=snapshot["recipient"], sentLanguage=snapshot.get("replyLanguage"),
                             version=snapshot["version"], rows=snapshot["rows"], total=snapshot["total"],
                             discount=snapshot["discount"], buyer=snapshot.get("buyer"))
                con.execute("UPDATE desk_records SET version=version+1,payload=? WHERE scope=?",(store.dump(saved["records"]),scope))
        store.event(con,scope,data["inquiry"],"emailApproved","",record["preview"]["subject"],"Employee")
    return {"ok":True}
