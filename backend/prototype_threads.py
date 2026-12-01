"""One mailbox, one operator. Preserve the actual parent message and quotation of each reply."""
import base64
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import formatdate, parseaddr
import hashlib
from html.parser import HTMLParser
import json
import re
import secrets

from flask import abort
from business import BY_ID, Invalid, integer
import prototype_store as store
import supplier_delivery
from live_config import live_workspace, publishes_demo_mailbox
from mail_providers import active_provider
from prototype_intake import INQUIRY_EXAMPLES, workbook
from quote_pdf import catalog_fields, line_amount, render_quote

MAILBOX="sales@example.invalid"


def workspace_mailbox():
    return active_provider().address if live_workspace() else MAILBOX


EXAMPLES={
    2401:("Casa Norte","es",12),2402:("Northline Hotel","en",4),2403:("禾日餐饮","zh-CN",6),
    2404:("Atelier Aube","en",3),2405:("山隅餐廳","zh-TW",8),2406:("Mercado Sur","es",5),
    2407:("Common Ground","en",2),2408:("Mesa Alta","es",7),2409:("澄禾酒店","zh-CN",8),
    2410:("Studio Pico","es",2),2411:("Elm House","en",3),2412:("Hearth & Table","en",2),2414:("Piazza Verde","es",4),
}
SCHEMA="""
CREATE TABLE IF NOT EXISTS mail_items(scope TEXT, mid TEXT, inquiry TEXT, direction TEXT, kind TEXT,
  sender TEXT, subject TEXT, body TEXT, stamp INTEGER, reply_to TEXT, refs TEXT, parent TEXT, method TEXT,
  quote_id TEXT, snapshot TEXT, docs TEXT, PRIMARY KEY(scope,mid));
CREATE INDEX IF NOT EXISTS mail_inquiry ON mail_items(scope,inquiry,stamp);
CREATE UNIQUE INDEX IF NOT EXISTS mail_quote ON mail_items(scope,quote_id) WHERE quote_id!='';
CREATE TABLE IF NOT EXISTS mail_answers(scope TEXT,mid TEXT,sku TEXT,qty INTEGER,excerpt TEXT,
  PRIMARY KEY(scope,mid,sku));
CREATE TABLE IF NOT EXISTS quote_mail_files(scope TEXT NOT NULL,mid TEXT NOT NULL,mime BLOB NOT NULL,
  PRIMARY KEY(scope,mid));
"""


def new_mid(): return "<"+secrets.token_hex(16)+"@lx-prototype.local>"


def put(con,scope,mid,inquiry,direction,kind,sender,subject,body,*,stamp=None,reply_to="",refs=(),parent="",method="",quote_id="",snapshot=None,docs=()):
    con.execute("INSERT INTO mail_items VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                (scope,mid,inquiry,direction,kind,sender,subject,body,stamp or store.timestamp(),reply_to,store.dump(list(refs)),parent,method,quote_id,store.dump(snapshot),store.dump(list(docs))))


def ensure_root(con,scope,ident):
    allow_examples = not live_workspace() or publishes_demo_mailbox()
    example=INQUIRY_EXAMPLES["orders"].get(ident) if allow_examples else None
    example_body="\n".join(example[EXAMPLES[int(ident[2:])][1]]) if example else None
    found=con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND kind='original'",(scope,ident)).fetchone()
    if found:
        if example_body and found["mid"]==f"<{ident.lower()}@customers.example>" and found["body"]!=example_body:
            con.execute("UPDATE mail_items SET body=? WHERE scope=? AND mid=?",(example_body,scope,found["mid"]))
            return con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,found["mid"])).fetchone()
        return found
    row=con.execute("SELECT payload FROM intakes WHERE scope=? AND id=?",(scope,ident)).fetchone()
    if row:
        q=json.loads(row[0]);subject=q["subject"];sender=q["sender"];stamp=q["created"]
        body="\n".join(d.get("text") or d["name"] for d in q["docs"])
    else:
        number=int(ident[2:]) if re.fullmatch(r"I-\d+",ident or "") else -1
        if not allow_examples or number not in EXAMPLES:abort(404,description="Inquiry not found.")
        client,lang,qty=EXAMPLES[number];sender="customer-"+str(number)+"@customers.example"
        subject=client+" · "+{"en":"Equipment inquiry","es":"Solicitud de cotización","zh-CN":"设备询价","zh-TW":"設備詢價"}[lang]
        body={"en":f"Please quote {qty} work tables, model MET-WTH-2430, for {client}.","es":f"Necesitamos {qty} mesas modelo MET-WTH-2430 para {client}.","zh-CN":f"请为{client}报价，型号 MET-WTH-2430 的工作台共 {qty} 台。","zh-TW":f"請為{client}報價，型號 MET-WTH-2430 的工作檯共 {qty} 臺。"}[lang]
        if example_body:body=example_body
        stamp=con.execute("SELECT started FROM spaces WHERE scope=?",(scope,)).fetchone()[0]-600000
    mid="<"+ident.lower()+"@customers.example>"
    put(con,scope,mid,ident,"in","original",sender,subject,body,stamp=stamp,method="original")
    if ident=="I-2401":
        put(con,scope,"<ask-2401@lx-prototype.local>",ident,"out","question",MAILBOX,"Re: "+subject,
            "¿Confirma 10 o 12 mesas MET-WTH-2430 para la cocina principal?",stamp=stamp+60000,
            reply_to=mid,refs=[mid],parent=mid,method="question")
    if ident=="I-2411":
        quote={"id":"Q-1011","version":1,"total":163200,"rows":[{"product":"MET-WTH-2430","qty":3,"unit":54400}]}
        put(con,scope,"<q-1011@lx-prototype.local>",ident,"out","quote",MAILBOX,"Re: "+subject,
            "Quotation Q-1011 · 3 × MET-WTH-2430 · USD 1,632.00. Freight is quoted separately.",stamp=stamp+60000,
            reply_to=mid,refs=[mid],parent=mid,method="quote",quote_id=quote["id"],snapshot=quote)
    return con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,mid)).fetchone()


def view(row):
    return {"mid":row["mid"],"inquiry":row["inquiry"],"direction":row["direction"],"kind":row["kind"],"sender":row["sender"],
            "subject":row["subject"],"body":row["body"],"stamp":row["stamp"],"replyTo":row["reply_to"],"refs":json.loads(row["refs"]),
            "parent":row["parent"],"method":row["method"],"quoteId":row["quote_id"],"snapshot":json.loads(row["snapshot"]),"docs":json.loads(row["docs"]),
            "attachments":[{"filename":row["quote_id"]+".pdf","contentType":"application/pdf"}] if row["kind"]=="quote" and row["quote_id"] else []}


def conversation(scope,ident,*,mailbox=None):
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        root=ensure_root(con,scope,ident)
        rows=con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? ORDER BY stamp,rowid",(scope,ident))
        answers=con.execute("SELECT a.mid,a.sku,a.qty,a.excerpt FROM mail_answers a JOIN mail_items m ON m.scope=a.scope AND m.mid=a.mid WHERE m.scope=? AND m.inquiry=?",(scope,ident)).fetchall()
        return {"mailbox":mailbox or workspace_mailbox(),"root":root["mid"],"messages":[view(r) for r in rows],"answers":[dict(a) for a in answers]}


def pending(scope):
    with store.db() as con:
        return [view(r) for r in con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry IS NULL ORDER BY stamp DESC,rowid DESC",(scope,))]


def reply_counts(scope):
    with store.db() as con:
        rows=con.execute("SELECT inquiry,max(stamp) AS last,count(*) AS n FROM mail_items WHERE scope=? AND kind='reply' AND inquiry IS NOT NULL GROUP BY inquiry",(scope,)).fetchall()
        n=con.execute("SELECT count(*) FROM mail_items WHERE scope=? AND inquiry IS NULL",(scope,)).fetchone()[0]
        rev=con.execute("SELECT coalesce(max(rowid),0) FROM events WHERE scope=? AND label NOT IN ('checkStart','checkRow')",(scope,)).fetchone()[0]
    return {"unlinked":n,"revision":rev,"byInquiry":{r["inquiry"]:{"count":r["n"],"stamp":r["last"]} for r in rows}}


def headers(refs):
    return re.findall(r"<[^<>\s]+>",str(refs or ""))[-80:]


def route_in(con,scope,sender,subject,body,mid,reply_to,refs,docs=()):
    old=con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,mid)).fetchone()
    if old:return view(old)
    parent=None;method="unlinked"
    for key in [*reversed(headers(reply_to)),*reversed(refs)]:
        demo_parent={"<ask-2401@lx-prototype.local>":"I-2401","<q-1011@lx-prototype.local>":"I-2411"}.get(key)
        seed=re.fullmatch(r"<i-(\d+)@customers\.example>",key)
        if seed and int(seed[1]) in EXAMPLES:demo_parent="I-"+seed[1]
        if demo_parent:ensure_root(con,scope,demo_parent)
        parent=con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=? AND inquiry IS NOT NULL",(scope,key)).fetchone()
        if parent:
            method="In-Reply-To" if key in headers(reply_to) else "References"
            break
    ident=parent["inquiry"] if parent else None
    put(con,scope,mid,ident,"in","reply",sender,subject,body,reply_to=reply_to,refs=refs,
        parent=parent["mid"] if parent else "",method=method,docs=docs)
    store.event(con,scope,ident or "mailbox","receive",reply_to or "—",subject+" · "+method,"Mailbox")
    return view(con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,mid)).fetchone())


def simulate(scope,p):
    ident=p.get("inquiry");body=str(p.get("text","")).strip()[:60000]
    if not body:raise Invalid("Enter the customer's reply.")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        root=ensure_root(con,scope,ident)
        parent=con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND mid=?",(scope,ident,p.get("parent"))).fetchone()
        if not parent:abort(404)
        mode=p.get("mode","headers")
        refs=[*json.loads(parent["refs"]),parent["mid"]] if mode in ("headers","references") else []
        return route_in(con,scope,root["sender"],"Re: "+root["subject"],body,new_mid(),parent["mid"] if mode=="headers" else "",refs)


class PlainHTML(HTMLParser):
    def __init__(self):super().__init__();self.parts=[];self.ignored=0
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style"):self.ignored+=1
        if tag in ("p","br","div","tr"):self.parts.append("\n")
    def handle_endtag(self,tag):
        if tag in ("script","style"):self.ignored=max(0,self.ignored-1)
    def handle_data(self,data):
        if not self.ignored:self.parts.append(data)


def read_eml(p, *, worksheets=False):
    try:
        raw=base64.b64decode(p["bytes"],validate=True)
    except (TypeError, ValueError, KeyError) as exc:
        raise Invalid("Could not read this .eml file.") from exc
    result=read_mail_bytes(raw, worksheets=worksheets)
    if worksheets:result.pop("sentAt")
    return result


def read_mail_bytes(raw, *, worksheets=False):
    try:
        if not 0<len(raw)<=8_000_000:raise Invalid("The .eml file must be under 8 MB.")
        msg=BytesParser(policy=policy.default).parsebytes(raw)
        part=msg.get_body(preferencelist=("plain","html"))
        body=part.get_content() if part else ""
        if part and part.get_content_type()=="text/html":
            parser=PlainHTML();parser.feed(body);body="".join(parser.parts)
        subject=str(msg.get("Subject",""))[:500];sender=parseaddr(str(msg.get("From","")))[1]
        if not sender and not subject:raise Invalid("Missing email headers.")
        ids=headers(msg.get("Message-ID"));mid=ids[0] if ids else "<"+hashlib.sha256(raw).hexdigest()+"@import.local>"
        reply_to=" ".join(headers(msg.get("In-Reply-To")));refs=headers(msg.get("References"))
        docs=[]
        for a in msg.iter_attachments() if worksheets else ():
            name=a.get_filename() or ""
            if name.lower().endswith((".xls",".xlsx",".xlsm",".csv")):
                docs.append(workbook({"name":name,"bytes":base64.b64encode(a.get_payload(decode=True)).decode()}))
        if len(store.dump(docs))>4_000_000:raise Invalid("Attached worksheets are too large to preview.")
    except Invalid:raise
    except (TypeError,ValueError,KeyError,LookupError) as exc:raise Invalid("Could not read this .eml file.") from exc
    result=dict(sender=sender,subject=subject,body=body[:60000],mid=mid,reply_to=reply_to,refs=refs,docs=docs)
    date=getattr(msg.get("Date"),"datetime",None)
    try:
        result["sentAt"]=int(date.timestamp()*1000) if date and date.tzinfo else None
    except (OSError,ValueError,OverflowError):
        result["sentAt"]=None
    return result


def receive_eml(scope,p):
    message = read_eml(p, worksheets=True)
    message.pop("sentAt", None)  # The inbox records when the message was received.
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        return route_in(con,scope,**message)


def manual_link(scope,p):
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        root=ensure_root(con,scope,p.get("inquiry"));ident=root["inquiry"]
        parent=con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND mid=?",(scope,ident,p.get("parent") or root["mid"])).fetchone()
        if not parent:abort(404)
        source=con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,p.get("mid"))).fetchone()
        if not source:abort(404)
        if source["inquiry"] and source["inquiry"]!=ident:abort(409)
        if not source["inquiry"]:
            con.execute("UPDATE mail_items SET inquiry=?,parent=?,method='manual' WHERE scope=? AND mid=?",(ident,parent["mid"],scope,source["mid"]))
            store.event(con,scope,ident,"link",source["subject"],parent["mid"],"Operator")
    return {"ok":True}


def quote_details(payload):
    quote=payload.get("quote")
    if not isinstance(quote,dict) or not isinstance(quote.get("id"),str) or not re.fullmatch(r"Q-[a-zA-Z0-9-]{3,40}",quote["id"]):
        raise Invalid("Invalid quotation.")
    return quote


def quote_context(con,scope,root):
    row=con.execute("""SELECT p.name,i.payload FROM assignments a JOIN projects p
        ON p.scope=a.scope AND p.id=a.project LEFT JOIN intakes i ON i.scope=a.scope AND i.id=a.inquiry
        WHERE a.scope=? AND a.inquiry=?""",(scope,root["inquiry"])).fetchone()
    if not row:abort(409,description="Select a project first.")
    lang=json.loads(row["payload"])["lang"] if row["payload"] else EXAMPLES[int(root["inquiry"][2:])][1]
    return {"project":row["name"],"language":lang,"title":root["subject"]}


def quote_snapshot(con,scope,root,quote,job,*,draft=False):
    discount=quote.get("discount",0)
    buyer=quote.get("buyer")
    rates={"restaurant":10,"contractor":18,"group":22,"dealer":30}
    if type(discount) is not int or discount not in (0,5,10,18,22,30):raise Invalid("Invalid discount.")
    if buyer is not None and (not isinstance(buyer,str) or rates.get(buyer)!=discount):raise Invalid("Invalid buyer discount.")
    if job or not draft:
        batch=store.check_snapshot(con,scope,job)
        bound=con.execute("SELECT inquiry FROM checks WHERE scope=? AND id=?",(scope,job)).fetchone()
        if bound["inquiry"]!=root["inquiry"] or batch["done"]!=batch["total"] or any(r.get("unit") is None for r in batch["rows"]):
            abort(409,description="Complete the checks for this inquiry first.")
        rows=[{"product":r["product"],"qty":r["qty"],"unit":r["unit"],"onHand":r["onHand"]} for r in batch["rows"]]
        created=batch["created"]
    else:
        # Older browser drafts predate saved verification jobs. Their original prices are for preview only.
        saved=quote.get("rows")
        if not isinstance(saved,list) or not 1<=len(saved)<=800:raise Invalid("Quotation rows are missing.")
        rows=[]
        for r in saved:
            if not isinstance(r,dict) or not isinstance(r.get("product"),str) or r["product"] not in BY_ID:
                raise Invalid("Unknown quotation item.")
            rows.append({"product":r["product"],"qty":integer(r.get("qty"),"Quantity",1,999999),
                         "unit":integer(r.get("unit"),"Unit price",0,999999999)})
        created=root["stamp"]
    for row in rows:
        row.update(catalog_fields(row["product"]))
    meta=quote_context(con,scope,root)
    if isinstance(quote.get("title"),str) and quote["title"].strip():meta["title"]=quote["title"].strip()[:180]
    if "replyLanguage" in quote:
        if quote["replyLanguage"] not in ("en","zh-CN","zh-TW","es"):raise Invalid("Unknown reply language.")
        meta["replyLanguage"]=quote["replyLanguage"]
    issued=integer(quote.get("created",created),"Quote timestamp",0,253402214400000)
    return {**meta,"id":quote["id"],"issued":issued,"rows":rows,"buyer":buyer,"discount":discount,
            "total":sum(line_amount(r,discount) for r in rows)}


def quotation_target(con, scope, root, payload, sender):
    own = {value.casefold() for value in (workspace_mailbox(), sender) if value}
    rows = con.execute("""SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND direction='in'
        ORDER BY stamp DESC,rowid DESC""", (scope,root["inquiry"]))
    parent = None
    recipient = ""
    for row in rows:
        if payload.get("parent") and row["mid"] != payload["parent"]:
            continue
        address = parseaddr(row["sender"] or "")[1]
        if re.fullmatch(r"[^\s<>@]+@[^\s<>@]+",address) and address.casefold() not in own:
            parent,recipient = row,address
            break
        if payload.get("parent"):
            parent = row
            break
    if parent is None:
        if payload.get("parent"):abort(409,description="找不到这份报价要回复的客户来信。")
        parent = root
    supplied = payload.get("to") or ""
    if not isinstance(supplied,str):raise Invalid("请填写客户的邮箱地址。")
    supplied = supplied.strip()
    if recipient and supplied and supplied.casefold() != recipient.casefold():
        abort(409,description="收件人与所回复来信的发件人不同，请核对收件人。")
    recipient = recipient or supplied
    if recipient and (not re.fullmatch(r"[^\s<>@]+@[^\s<>@]+",recipient) or recipient.casefold() in own):
        raise Invalid("请填写客户的邮箱地址。")
    return parent,recipient


def quote_mime(subject,body,parent,root,mid,refs,stamp,snapshot,pdf,*,draft=False,sender=MAILBOX,recipient=None):
    message=EmailMessage(policy=policy.SMTP)
    message["From"]=sender
    address=recipient if recipient is not None else parseaddr(parent["sender"] if parent and parent["direction"]=="in" else root["sender"])[1]
    if re.fullmatch(r"[^\s<>@]+@[^\s<>@]+",address):message["To"]=address
    message["Subject"]=" ".join(subject.splitlines())
    message["Date"]=formatdate(stamp/1000,usegmt=True)
    message["Message-ID"]=mid
    if parent:
        message["In-Reply-To"]=parent["mid"]
        message["References"]=" ".join(refs)
    if draft:message["X-Unsent"]="1"
    message.set_content(body)
    if snapshot:message.add_attachment(pdf,maintype="application",subtype="pdf",filename=snapshot["id"]+".pdf")
    return message.as_bytes()


def sent_quote_snapshot(con,scope,root,row):
    snapshot=json.loads(row["snapshot"])
    if not all(key in snapshot for key in ("project","title","language")):
        snapshot={**quote_context(con,scope,root),**snapshot}
    snapshot.setdefault("issued",row["stamp"])
    return snapshot


def archived_mime(con,scope,root,row):
    stored=con.execute("SELECT mime FROM quote_mail_files WHERE scope=? AND mid=?",(scope,row["mid"])).fetchone()
    if stored:return stored["mime"]
    # Pre-archive messages used the original six-column layout, including the model.
    snapshot=sent_quote_snapshot(con,scope,root,row)
    parent=con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,row["parent"])).fetchone()
    raw=quote_mime(row["subject"],row["body"],parent,root,row["mid"],json.loads(row["refs"]),row["stamp"],
                   snapshot,render_quote(snapshot,internal_preview=True))
    con.execute("INSERT INTO quote_mail_files VALUES(?,?,?)",(scope,row["mid"],raw))
    return raw


def quote_file(scope,p):
    quote=quote_details(p)
    fmt=p.get("format","pdf")
    if fmt not in ("pdf","eml"):raise Invalid("Choose PDF or EML.")
    to_render=None
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        root=ensure_root(con,scope,p.get("inquiry"))
        old=con.execute("SELECT * FROM mail_items WHERE scope=? AND quote_id=?",(scope,quote["id"])).fetchone()
        if old:
            if old["inquiry"]!=root["inquiry"]:abort(409)
            if fmt=="pdf" and p.get("preview") is True:
                to_render=sent_quote_snapshot(con,scope,root,old)
            else:
                raw=archived_mime(con,scope,root,old)
                if fmt=="pdf":
                    msg=BytesParser(policy=policy.default).parsebytes(raw)
                    raw=next(msg.iter_attachments()).get_payload(decode=True)
        else:
            if p.get("sent"):abort(404,description="The sent quotation was not found.")
            snapshot=quote_snapshot(con,scope,root,quote,p.get("job"),draft=True)
            if fmt=="pdf":
                to_render=snapshot
            else:
                box=supplier_delivery.account(scope)
                sender=box.address if box else workspace_mailbox()
                parent,to=quotation_target(con,scope,root,p,sender)
                body=p.get("body")
                if not isinstance(body,str) or not body.strip() or len(body)>60000:raise Invalid("A reply body is required.")
                refs=[*json.loads(parent["refs"]),parent["mid"]]
                raw=quote_mime("Re: "+root["subject"],body,parent,root,"<draft-"+quote["id"]+"@lx-prototype.local>",
                               refs,snapshot["issued"],snapshot,render_quote(snapshot),draft=True,sender=sender,recipient=to)
    if to_render is not None:
        raw=render_quote(to_render,internal_preview=p.get("preview") is True)
    return raw,quote["id"]+"."+fmt,"application/pdf" if fmt=="pdf" else "message/rfc822"


def outgoing(scope,p,kind):
    ident=p.get("inquiry")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        root=ensure_root(con,scope,ident)
        if not con.execute("SELECT 1 FROM assignments WHERE scope=? AND inquiry=?",(scope,ident)).fetchone():abort(409,description="Select a project first.")
        text=p.get("body")
        if not isinstance(text,str) or not text.strip() or len(text)>60000:raise Invalid("Enter the message text (up to 60000 characters).")
        parent=con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND mid=?",(scope,ident,p.get("parent"))).fetchone() if p.get("parent") else con.execute("SELECT * FROM mail_items WHERE scope=? AND inquiry=? AND direction='in' ORDER BY stamp DESC,rowid DESC LIMIT 1",(scope,ident)).fetchone()
        if not parent:abort(404)
        qid="";snapshot=None
        if kind=="quote":
            q=quote_details(p);qid=q["id"]
            old=con.execute("SELECT * FROM mail_items WHERE scope=? AND quote_id=?",(scope,qid)).fetchone()
            if old:
                if old["inquiry"]!=ident:abort(409)
                return view(old)
            snapshot=quote_snapshot(con,scope,root,q,p.get("job"))
            snapshot["version"]=1+con.execute("SELECT count(*) FROM mail_items WHERE scope=? AND inquiry=? AND kind='quote'",(scope,ident)).fetchone()[0]
        if snapshot:
            parent,to=quotation_target(con,scope,root,p,MAILBOX)
            snapshot["recipient"]=to
        mid=new_mid();refs=[*json.loads(parent["refs"]),parent["mid"]]
        stamp=store.timestamp();subject="Re: "+root["subject"]
        if snapshot:
            raw=quote_mime(subject,text,parent,root,mid,refs,stamp,snapshot,render_quote(snapshot),recipient=to)
            con.execute("INSERT INTO quote_mail_files VALUES(?,?,?)",(scope,mid,raw))
        put(con,scope,mid,ident,"out",kind,MAILBOX,subject,text,stamp=stamp,reply_to=parent["mid"],refs=refs,parent=parent["mid"],method=kind,quote_id=qid,snapshot=snapshot)
        store.event(con,scope,ident,"send" if kind=="quote" else "message",parent["mid"],text,"Operator")
        return view(con.execute("SELECT * FROM mail_items WHERE scope=? AND mid=?",(scope,mid)).fetchone())


def apply_answer(scope,p):
    mid=p.get("mid");ident=p.get("inquiry");sku=str(p.get("sku","")).strip().upper()
    value=p.get("qty");excerpt=str(p.get("excerpt","")).strip()
    if type(value) is not int or not 1<=value<=999999 or not sku or not re.search(r"(?<!\d)"+str(value)+r"(?!\d)",excerpt):
        raise Invalid("Enter a quantity found in the selected original sentence.")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        row=con.execute("SELECT body FROM mail_items WHERE scope=? AND inquiry=? AND mid=? AND kind='reply'",(scope,ident,mid)).fetchone()
        if not row or not excerpt or excerpt not in row["body"]:raise Invalid("The selected sentence is missing from this reply.")
        store.evidence_edit(scope,{"inquiry":ident,"key":"qty:"+sku,"value":value,"before":p.get("before","")},"Operator",con)
        con.execute("INSERT OR REPLACE INTO mail_answers VALUES(?,?,?,?,?)",(scope,mid,sku,value,excerpt))
        store.event(con,scope,ident,"answer",mid,sku+" × "+str(value)+" · "+excerpt,"Operator")
    return {"ok":True}
