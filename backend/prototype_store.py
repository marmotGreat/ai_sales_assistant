"""Isolated local project, document and live verification data for the three UI prototypes."""
from collections import Counter
from contextlib import contextmanager, nullcontext
from datetime import date
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time
import unicodedata

from flask import abort
from business import BY_ID, DATA, FURNITURE, PRODUCTS, ROOM_MATERIALS, Invalid, integer, validate_layout
from prototype_intake import read_sources
from mail_providers import active_provider


EXISTING = {2401:"Casa Norte",2402:"Northline Hotel",2403:"禾日餐饮",2404:"Atelier Aube",
            2405:"山隅餐廳",2406:"Mercado Sur",2410:"Studio Pico",2411:"Elm House"}
UNASSIGNED = {f"I-{n}" for n in (2407,2408,2409,2412,2414)}
SAMPLE_SCOPE = "public-sales-sample"
CONFIRMED_STOCK = {"FLO-305PT": 5, "MET-WT-2430": 20}
DEMO_STOCK = {"MET-WTH-2430": 18, "MET-UBS-118": 4}
INITIAL_STOCK = {**DEMO_STOCK, **CONFIRMED_STOCK}
_setup = threading.Lock()
_ready = set()
SCHEMA = """
CREATE TABLE IF NOT EXISTS spaces(scope TEXT PRIMARY KEY, started INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS projects(scope TEXT, id TEXT, name TEXT, created INTEGER, PRIMARY KEY(scope,id), UNIQUE(scope,name));
CREATE TABLE IF NOT EXISTS assignments(scope TEXT, inquiry TEXT, project TEXT, PRIMARY KEY(scope,inquiry));
CREATE TABLE IF NOT EXISTS intakes(scope TEXT, id TEXT, payload TEXT, PRIMARY KEY(scope,id));
CREATE TABLE IF NOT EXISTS evidence_edits(scope TEXT, inquiry TEXT, key TEXT, value TEXT, PRIMARY KEY(scope,inquiry,key));
CREATE TABLE IF NOT EXISTS inventory(scope TEXT, product TEXT, unit INTEGER, qty INTEGER, eta TEXT, changed INTEGER, PRIMARY KEY(scope,product));
CREATE TABLE IF NOT EXISTS manufacturers(scope TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,name_key TEXT NOT NULL,PRIMARY KEY(scope,id),UNIQUE(scope,name_key));
CREATE TABLE IF NOT EXISTS product_manufacturers(scope TEXT NOT NULL,product TEXT NOT NULL,manufacturer TEXT NOT NULL,PRIMARY KEY(scope,product));
CREATE TABLE IF NOT EXISTS events(scope TEXT, inquiry TEXT, label TEXT, stamp INTEGER, actor TEXT, old TEXT, new TEXT);
CREATE INDEX IF NOT EXISTS event_scope ON events(scope,inquiry);
CREATE TABLE IF NOT EXISTS checks(id TEXT PRIMARY KEY,scope TEXT,project TEXT,inquiry TEXT,signature TEXT,created INTEGER);
CREATE INDEX IF NOT EXISTS check_scope ON checks(scope,project,inquiry,signature,created);
CREATE TABLE IF NOT EXISTS check_rows(job TEXT,idx INTEGER,product TEXT,need INTEGER,status TEXT,result TEXT,PRIMARY KEY(job,idx));
CREATE INDEX IF NOT EXISTS waiting_checks ON check_rows(status,job);
CREATE TABLE IF NOT EXISTS supplier_deliveries(scope TEXT NOT NULL,id TEXT NOT NULL,day INTEGER NOT NULL,
    manufacturer TEXT NOT NULL,project TEXT NOT NULL,inquiry TEXT NOT NULL,started INTEGER NOT NULL,state TEXT NOT NULL,
    payload TEXT NOT NULL,PRIMARY KEY(scope,id));
CREATE INDEX IF NOT EXISTS supplier_delivery_day ON supplier_deliveries(scope,day,manufacturer);
CREATE TABLE IF NOT EXISTS private_mailboxes(address TEXT PRIMARY KEY, scope TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS demo_baselines(scope TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS desk_records(scope TEXT PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS private_senders(scope TEXT PRIMARY KEY, address TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS customer_outbox(scope TEXT, id TEXT, inquiry TEXT NOT NULL, started INTEGER NOT NULL,
    state TEXT NOT NULL, envelope TEXT NOT NULL, mime BLOB NOT NULL, PRIMARY KEY(scope,id));
CREATE TABLE IF NOT EXISTS imap_state(scope TEXT, account TEXT, epoch TEXT NOT NULL, cursor INTEGER NOT NULL,
    last_checked INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '', messages INTEGER, unseen INTEGER,
    classification_error TEXT NOT NULL DEFAULT '', PRIMARY KEY(scope,account));
CREATE TABLE IF NOT EXISTS imap_mail(scope TEXT, account TEXT, mid TEXT, received INTEGER NOT NULL, content TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'queued', inquiry TEXT NOT NULL DEFAULT '', decision TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY(scope,account,mid));
CREATE INDEX IF NOT EXISTS imap_queue ON imap_mail(scope,account,state,received);
"""


def timestamp():
    return round(time.time()*1000)


def dump(value):
    return json.dumps(value,ensure_ascii=False,separators=(",",":"))


def discard_legacy_approvals(con):
    from live_config import publishes_demo_mailbox
    if not publishes_demo_mailbox():
        return
    if not con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='email_approvals'").fetchone():
        return
    mailbox = con.execute("SELECT scope FROM private_mailboxes WHERE address=? COLLATE NOCASE",
                          (active_provider().address,)).fetchone()
    if mailbox:
        scope, now = mailbox[0], timestamp()
        con.execute("""INSERT INTO events(scope,inquiry,label,stamp,actor,old,new)
            SELECT scope,json_extract(payload,'$.draft.inquiry'),'emailDraftDiscarded',?,'System','',
                   json_extract(payload,'$.preview.subject')
            FROM email_approvals WHERE scope=? AND lease<=?""", (now, scope, now))
        con.execute("DELETE FROM email_approvals WHERE scope=? AND lease<=?", (scope, now))


@contextmanager
def db():
    path=os.environ.get("QUOTE_PROTOTYPE_DB",str(DATA/"ui-prototypes.sqlite3"))
    with _setup:
        if path not in _ready:
            Path(path).parent.mkdir(parents=True,exist_ok=True)
            setup=sqlite3.connect(path,timeout=10)
            try:
                from prototype_threads import SCHEMA as MAIL_SCHEMA
                from prototype_insights import SCHEMA as INSIGHTS_SCHEMA
                setup.execute("PRAGMA journal_mode=WAL")
                setup.executescript(SCHEMA+MAIL_SCHEMA+INSIGHTS_SCHEMA)
                state_columns={r[1] for r in setup.execute("PRAGMA table_info(imap_state)")}
                for column in ("messages","unseen"):
                    if column not in state_columns:setup.execute(f"ALTER TABLE imap_state ADD COLUMN {column} INTEGER")
                if "classification_error" not in state_columns:
                    setup.execute("ALTER TABLE imap_state ADD COLUMN classification_error TEXT NOT NULL DEFAULT ''")
                # Backfill only original, untouched demo rows in existing workspaces.
                with setup:
                    # Older workspaces gain the new SKUs with unconfirmed stock. Preserve operator entries.
                    setup.executemany("INSERT OR IGNORE INTO inventory(scope,product,unit,qty,eta,changed) "
                                      "SELECT scope,?,?,NULL,'',started FROM spaces",
                                      [(p["id"], p["priceCents"]) for p in ROOM_MATERIALS])
                    setup.executemany("""
                        UPDATE inventory SET qty=?, changed=?
                        WHERE product=? AND qty IS NULL AND changed=(
                            SELECT started FROM spaces WHERE spaces.scope=inventory.scope
                        )
                    """, [(INITIAL_STOCK[sku],timestamp(),sku) for sku in ("FLO-305PT","MET-WT-2430")])
                    setup.executemany("""
                        UPDATE inventory SET qty=NULL WHERE product=? AND qty=? AND eta=''
                        AND scope IN (SELECT scope FROM private_mailboxes)
                        AND changed=(SELECT started FROM spaces WHERE spaces.scope=inventory.scope)
                    """, DEMO_STOCK.items())
                    discard_legacy_approvals(setup)
            finally:
                setup.close()
            _ready.add(path)
    con=sqlite3.connect(path,timeout=10)
    con.row_factory=sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()


def event(con,scope,inquiry,label,old,new,actor="Alex Morgan"):
    con.execute("INSERT INTO events VALUES(?,?,?,?,?,?,?)",(scope,inquiry,label,timestamp(),actor,old,new))


def start_space(scope, *, connection=None, demo=True):
    stamp=timestamp()
    with (nullcontext(connection) if connection is not None else db()) as con:
        con.execute("INSERT INTO spaces VALUES(?,?)",(scope,stamp))
        for number,name in (EXISTING.items() if demo else ()):
            key=f"P-{number}"
            con.execute("INSERT INTO projects VALUES(?,?,?,?)",(scope,key,name,stamp))
            con.execute("INSERT INTO assignments VALUES(?,?,?)",(scope,f"I-{number}",key))
        stock = INITIAL_STOCK if demo else CONFIRMED_STOCK
        con.executemany("INSERT INTO inventory VALUES(?,?,?,?,?,?)",(
            (scope,p["id"],p["priceCents"],stock.get(p["id"]),"",stamp) for p in [*PRODUCTS, *ROOM_MATERIALS]))
    return stamp


def private_scope():
    from live_config import publishes_demo_mailbox
    address = active_provider().address
    if not address:
        raise Invalid("请配置服务端邮箱。")
    with db() as con:
        row=con.execute("SELECT scope FROM private_mailboxes WHERE address=?",(address,)).fetchone()
        if not row:
            con.execute("BEGIN IMMEDIATE")
            row=con.execute("SELECT scope FROM private_mailboxes WHERE address=?",(address,)).fetchone()
        if row:
            scope=row[0]
        else:
            scope=secrets.token_urlsafe(24)
            start_space(scope, connection=con, demo=False)
            con.execute("INSERT INTO private_mailboxes VALUES(?,?)",(address,scope))
        if publishes_demo_mailbox() and not con.execute("SELECT 1 FROM demo_baselines WHERE scope=?", (scope,)).fetchone():
            if con.execute("INSERT OR IGNORE INTO demo_baselines VALUES(?)", (scope,)).rowcount:
                started = con.execute("SELECT started FROM spaces WHERE scope=?", (scope,)).fetchone()[0]
                for number, name in EXISTING.items():
                    key = f"P-{number}"
                    con.execute("INSERT OR IGNORE INTO projects VALUES(?,?,?,?)", (scope,key,name,started))
                    project = con.execute("SELECT id FROM projects WHERE scope=? AND (id=? OR name=?) ORDER BY id=? DESC LIMIT 1",(scope,key,name,key)).fetchone()[0]
                    con.execute("INSERT OR IGNORE INTO assignments VALUES(?,?,?)", (scope,f"I-{number}",project))
                con.executemany("UPDATE inventory SET qty=?,changed=? WHERE scope=? AND product=? AND qty IS NULL AND changed=?",
                                [(qty,max(timestamp(),started+1),scope,sku,started) for sku,qty in DEMO_STOCK.items()])
        return scope


def sample_started():
    with db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT started FROM spaces WHERE scope=?", (SAMPLE_SCOPE,)).fetchone()
        return row[0] if row is not None else start_space(SAMPLE_SCOPE, connection=con)


def authenticated(scope):
    if not isinstance(scope,str) or not 12<=len(scope)<=80:
        abort(404)
    with db() as con:
        row=con.execute("SELECT started FROM spaces WHERE scope=?",(scope,)).fetchone()
    if not row: abort(404)
    return row[0]


def workspace(scope):
    from incoming_mail import pending
    with db() as con:
        con.execute("BEGIN")
        projects=[dict(r) for r in con.execute("SELECT id,name,created FROM projects WHERE scope=? ORDER BY created DESC,id",(scope,))]
        assignments=dict(con.execute("SELECT inquiry,project FROM assignments WHERE scope=?",(scope,)))
        imported=[json.loads(r[0]) for r in con.execute("SELECT payload FROM intakes WHERE scope=? ORDER BY rowid DESC",(scope,))]
        imported.extend(item for _, _, item in pending(con, scope))
        imported.sort(key=lambda item: item.get("created", 0), reverse=True)
        inventory={r["product"]:dict(r) for r in con.execute("SELECT product,unit,qty,eta,changed FROM inventory WHERE scope=?",(scope,))}
        manufacturers=[dict(r) for r in con.execute("SELECT id,name FROM manufacturers WHERE scope=? ORDER BY name,id",(scope,))]
        product_manufacturers=dict(con.execute("SELECT product,manufacturer FROM product_manufacturers WHERE scope=?",(scope,)))
        customer_pending=[{"id":r["id"],"inquiry":r["inquiry"],"to":json.loads(r["envelope"])["to"]} for r in con.execute(
            "SELECT id,inquiry,envelope FROM customer_outbox WHERE scope=? AND (state='uncertain' OR started<?)",(scope,timestamp()-300000))]
        deliveries={}
        unresolved=[]
        for row in con.execute("SELECT id,state,started,payload FROM supplier_deliveries WHERE scope=?",(scope,)):
            delivery=json.loads(row["payload"])
            if row["state"]=="sent":
                deliveries[row["id"]]=delivery
            elif row["state"]=="uncertain" or row["started"]<timestamp()-300000:
                unresolved.append({k:delivery[k] for k in ("project","inquiry","messageId","from","to","subject")})
        edits={}
        for r in con.execute("SELECT inquiry,key,value FROM evidence_edits WHERE scope=? ORDER BY rowid",(scope,)):
            edits.setdefault(r[0],{})[r[1]]=json.loads(r[2])
        history={}
        for r in con.execute("SELECT * FROM events WHERE scope=? ORDER BY rowid",(scope,)):
            history.setdefault(r["inquiry"],[]).append({"when":r["stamp"],"action":r["label"],"actor":r["actor"],"before":r["old"],"after":r["new"]})
    return dict(projects=projects,assignments=assignments,imported=imported,stock=inventory,edits=edits,history=history,
                manufacturers=manufacturers,productManufacturers=product_manufacturers,
                supplierDeliveries=deliveries,unresolvedSupplierMail=unresolved,unresolvedCustomerMail=customer_pending)


def assign_manufacturer(scope, payload):
    expected=payload.get("products")
    if not isinstance(expected,dict) or not expected or any(sku not in BY_ID or not isinstance(old,str) for sku,old in expected.items()):
        raise Invalid("Choose catalog products to associate.")
    ident=payload.get("id","")
    name=payload.get("name","")
    if not isinstance(name,str) or not isinstance(ident,str):
        raise Invalid("Choose a manufacturer or enter its name.")
    name=" ".join(name.split())
    if bool(ident)==bool(name) or len(name)>100:
        raise Invalid("Choose a manufacturer or enter its name (1–100 characters).")
    with db() as con:
        con.execute("BEGIN IMMEDIATE")
        if name:
            normalized=unicodedata.normalize("NFKC",name).casefold()
            row=con.execute("SELECT id,name FROM manufacturers WHERE scope=? AND name_key=?",(scope,normalized)).fetchone()
            if not row:
                count=con.execute("SELECT count(*) FROM manufacturers WHERE scope=?",(scope,)).fetchone()[0]
                ident=f"MFR-{count+1:04d}"
                con.execute("INSERT INTO manufacturers VALUES(?,?,?,?)",(scope,ident,name,normalized))
            else:
                ident,name=row
                linked=dict(con.execute("SELECT product,manufacturer FROM product_manufacturers WHERE scope=?",(scope,)))
                if any(linked.get(sku)!=ident for sku in expected):
                    abort(409,description="This manufacturer name exists. Select its registered ID.")
        else:
            row=con.execute("SELECT name FROM manufacturers WHERE scope=? AND id=?",(scope,ident)).fetchone()
            if not row: raise Invalid("Select a registered manufacturer.")
            name=row[0]
        previous=dict(con.execute("SELECT product,manufacturer FROM product_manufacturers WHERE scope=?",(scope,)))
        for sku,old in expected.items():
            current=previous.get(sku,"")
            if current==ident:continue
            if current!=old:abort(409,description="The manufacturer assignment changed. Refresh and check it again.")
            con.execute("INSERT OR REPLACE INTO product_manufacturers VALUES(?,?,?)",(scope,sku,ident))
            event(con,scope,"inventory","manufacturer",sku+" "+current,sku+" "+ident+" "+name)
    return {"id":ident,"name":name}


def existing_project(con,scope,project):
    row=con.execute("SELECT name FROM projects WHERE scope=? AND id=?",(scope,project)).fetchone()
    if not row: abort(404,description="Choose a project first.")
    return row["name"]


def create_project(scope,name,actor="Alex Morgan",connection=None):
    name=str(name or "").strip()
    if not 1<=len(name)<=100: raise Invalid("Enter a project name (1–100 characters).")
    key="P-"+secrets.token_hex(6)
    with (nullcontext(connection) if connection is not None else db()) as con:
        try: con.execute("INSERT INTO projects VALUES(?,?,?,?)",(scope,key,name,timestamp()))
        except sqlite3.IntegrityError: abort(409,description="A project with this name already exists.")
        event(con,scope,key,"project","",name,actor)
    return key


def room_order(scope, payload):
    project = payload.get("project")
    lang = payload.get("language", "en")
    labels = {"en": "Room equipment", "zh-CN": "布局设备", "zh-TW": "配置設備", "es": "Equipos del plano"}
    if not isinstance(project, str) or not isinstance(lang, str) or lang not in labels:
        raise Invalid("Choose a project and a supported language.")
    floor_plan = validate_layout(payload.get("room"), payload.get("items"), room_limits=(96, 1800))
    counts = Counter(piece["product"] for piece in floor_plan["items"])
    for piece in floor_plan["room"].get("furniture", []):
        counts.update(FURNITURE[piece["product"]]["materials"])
    if not counts:
        raise Invalid("Place at least one item in the room.")
    # Reopening an unchanged drawing or retrying a lost response resumes the same order.
    digest = hashlib.sha256(dump([project, floor_plan]).encode("utf-8")).hexdigest()
    ident = "U-R" + digest[:24]
    with db() as con:
        con.execute("BEGIN IMMEDIATE")
        name = existing_project(con, scope, project)
        if con.execute("SELECT 1 FROM intakes WHERE scope=? AND id=?", (scope, ident)).fetchone():
            return ident
        subject = name + " · " + labels[lang]
        stamp = timestamp()
        lines = "\n".join(f"{sku} × {qty}" for sku, qty in counts.items())
        data = {"id": ident, "project": name, "client": name, "projectId": project, "floorPlan": floor_plan,
                "sender": "Alex Morgan", "owner": "Alex Morgan", "initials": name[:2].upper(), "lang": lang,
                "subject": subject, "qty": sum(counts.values()), "attachments": 0, "created": stamp,
                "time": time.strftime("%H:%M"), "docs": [{"kind": "text", "name": labels[lang], "lang": lang, "text": lines}]}
        con.execute("INSERT INTO intakes VALUES(?,?,?)", (scope, ident, dump(data)))
        con.execute("INSERT INTO assignments VALUES(?,?,?)", (scope, ident, project))
        event(con, scope, ident, "layout", name, subject + " · " + lines)
    return ident


def assign(scope,payload):
    from incoming_mail import file_pending
    from live_config import private_mode, publishes_demo_mailbox
    ident,project=payload.get("inquiry"),payload.get("project")
    new_name = payload.get("newProject")
    if not isinstance(ident,str) or bool(project) == bool(new_name):
        raise Invalid("请选择邮件和所属项目。")
    with db() as con:
        con.execute("BEGIN IMMEDIATE")
        old=con.execute("SELECT project FROM assignments WHERE scope=? AND inquiry=?",(scope,ident)).fetchone()
        if old:
            if old[0] == project or (isinstance(new_name, str) and existing_project(con,scope,old[0]) == new_name.strip()):
                return old[0]
            abort(409,description="这封邮件已归入其他项目，请查看最新归属。")
        incoming=con.execute("SELECT 1 FROM imap_mail WHERE scope=? AND inquiry=? AND state IN ('extracted','inquiry','revision','review')",(scope,ident)).fetchone()
        sample = ident in UNASSIGNED and (not private_mode() or publishes_demo_mailbox())
        if not sample and not incoming and not file_pending(con,scope,ident):
            abort(409,description="这封邮件的状态已更新，请返回列表查看。")
        if new_name:
            project=create_project(scope,new_name,connection=con)
        name=existing_project(con,scope,project)
        con.execute("INSERT INTO assignments VALUES(?,?,?)",(scope,ident,project))
        event(con,scope,ident,"assign","",name)
        return project


def import_inquiry(scope,payload,actor="Alex Morgan",connection=None):
    from mail_extraction import recognize_documents
    project=payload.get("project")
    new_project=payload.get("newProject") if not project else None
    if not new_project:
        with (nullcontext(connection) if connection is not None else db()) as con: existing_project(con,scope,project)
    read_started=timestamp()
    docs=read_sources(payload)
    if len(dump(docs))>4_000_000: raise Invalid("Split this inquiry into smaller workbooks.")
    recognition=recognize_documents(docs,read_started)
    supplied_subject=str(payload.get("subject") or "").strip()[:180]
    subject=supplied_subject or (docs[0]["name"] if docs[0]["kind"]=="workbook" else "Quotation")
    sender=str(payload.get("sender") or "").strip()[:80] or actor
    ident="U-"+secrets.token_hex(6)
    with (nullcontext(connection) if connection is not None else db()) as con:
        if new_project:
            project=create_project(scope,new_project,actor,connection=con)
        name=existing_project(con,scope,project)
        data={"id":ident,"project":name,"client":name,"projectId":project,"sender":sender,"initials":name[:2].upper(),
              "lang":docs[0]["lang"],"subject":subject,"subjectExplicit":bool(supplied_subject),"qty":0,"attachments":sum(d["kind"]=="workbook" for d in docs),
              "time":time.strftime("%H:%M"),"owner":actor,"docs":docs,"readStarted":read_started,"created":timestamp(),"recognition":recognition}
        con.execute("INSERT INTO intakes VALUES(?,?,?)",(scope,ident,dump(data)))
        con.execute("INSERT INTO assignments VALUES(?,?,?)",(scope,ident,project))
        event(con,scope,ident,"import","",subject+" · "+", ".join(d.get("name") or "Email" for d in docs),actor)
        event(con,scope,ident,"aiExtract","",str(recognition["count"]),recognition["engine"])
    payload["project"]=project
    return ident


def reviewable_inquiry(con, scope, ident):
    from incoming_mail import pending
    from live_config import private_mode, publishes_demo_mailbox

    if not isinstance(ident, str) or not ident:
        return False
    if con.execute("""SELECT 1 FROM assignments WHERE scope=? AND inquiry=?
                      UNION ALL SELECT 1 FROM intakes WHERE scope=? AND id=? LIMIT 1""",
                   (scope, ident, scope, ident)).fetchone():
        return True
    if ident in UNASSIGNED:
        return not private_mode() or publishes_demo_mailbox()
    # Unthreaded .eml imports live in the inbox until the operator files them.
    return ident.startswith("U-E") and next(pending(con, scope, ident), None) is not None


def evidence_edit(scope,payload,actor="Alex Morgan",connection=None):
    inquiry,key,value=payload.get("inquiry"),str(payload.get("key","")),payload.get("value")
    if not key or key.startswith("row:") or len(key)>4096 or len(dump(value))>4096: raise Invalid("Invalid field selection.")
    with (nullcontext(connection) if connection is not None else db()) as con:
        if not reviewable_inquiry(con, scope, inquiry): abort(404)
        old=con.execute("SELECT value FROM evidence_edits WHERE scope=? AND inquiry=? AND key=?",(scope,inquiry,key)).fetchone()
        con.execute("INSERT OR REPLACE INTO evidence_edits VALUES(?,?,?,?)",(scope,inquiry,key,dump(value)))
        event(con,scope,inquiry,"confirm",key+" · "+(old[0] if old else str(payload.get("before",""))[:300]),key+" · "+dump(value),actor)


def record_extraction(scope, payload):
    inquiry, count = payload.get("inquiry"), payload.get("count")
    if not isinstance(inquiry, str) or type(count) is not int or count < 0:
        raise Invalid("无效的识别结果。")
    with db() as con:
        con.execute("BEGIN IMMEDIATE")
        if not reviewable_inquiry(con, scope, inquiry):
            abort(404)
        if not con.execute("SELECT 1 FROM events WHERE scope=? AND inquiry=? AND label='aiExtract'", (scope, inquiry)).fetchone():
            event(con, scope, inquiry, "aiExtract", "", str(count), "Recognition")


def change_result_row(con, scope, inquiry, item, tab, payload, previous):
    operation = payload["operation"]
    if operation == "add":
        model = payload.get("model")
        if not re.fullmatch(r"MANUAL:[0-9A-Z-]{12,64}", item) or not isinstance(model, str) or model not in BY_ID:
            raise Invalid("Choose a model from the price book.")
        qty = integer(payload.get("qty"), "Quantity", 1, 999999)
        sheet = integer(payload.get("sheet"), "Sheet", 0, 29)
        intake = con.execute("SELECT payload FROM intakes WHERE scope=? AND id=?", (scope, inquiry)).fetchone()
        if intake:
            docs = json.loads(intake[0])["docs"]
            if tab >= len(docs) or sheet >= (len(docs[tab]["sheets"]) if docs[tab]["kind"] == "workbook" else 1):
                raise Invalid("Choose a source in this inquiry.")
        value = dict(tab=tab, sheet=sheet, model=model, qty=qty)
        if previous is not None and previous != value:
            abort(409, description="This line changed while you were editing.")
    elif operation == "remove":
        value = False
    else:
        raise Invalid("Unknown row operation.")
    if previous == value:
        return
    key = "row:" + item
    con.execute("INSERT OR REPLACE INTO evidence_edits VALUES(?,?,?,?)", (scope, inquiry, key, dump(value)))
    event(con, scope, inquiry, "confirm", key, key + " · " + dump(value))


def correct_result(scope, payload):
    inquiry, item = payload.get("inquiry"), payload.get("item")
    lang, tab, changes = payload.get("language"), payload.get("tab"), payload.get("changes")
    if not isinstance(item, str) or not 1 <= len(item) <= 4000 or lang not in ("en", "es", "zh-CN", "zh-TW"):
        raise Invalid("Choose a recognized line.")
    integer(tab, "Source", 0, 40)
    keys = {"model": "sku", "qty": "qty", "category": "category", "description": "description:"+lang,
            "amount": f"sourceAmount:{tab}"}
    if lang != "en":
        keys["english"] = "description:en"
    if "operation" not in payload and (not isinstance(changes, dict) or not changes or not changes.keys() <= keys.keys()):
        raise Invalid("Choose the fields to correct.")
    with db() as con:
        con.execute("BEGIN IMMEDIATE")
        if not reviewable_inquiry(con, scope, inquiry):
            abort(404)
        marker = con.execute("SELECT value FROM evidence_edits WHERE scope=? AND inquiry=? AND key=?",
                             (scope, inquiry, "row:" + item)).fetchone()
        row_state = json.loads(marker[0]) if marker else None
        if "operation" in payload:
            return change_result_row(con, scope, inquiry, item, tab, payload, row_state)
        if row_state is False:
            abort(409, description="This line changed while you were editing.")
        if "expectedModel" in payload:
            row = con.execute("SELECT value FROM evidence_edits WHERE scope=? AND inquiry=? AND key=?",
                              (scope, inquiry, "sku:" + item)).fetchone()
            current = json.loads(row[0]) if row else None
            model_change = changes.get("model")
            retry = isinstance(model_change, dict) and model_change.get("value") == current
            if current != payload["expectedModel"] and not retry:
                abort(409, description="This line changed while you were editing.")
        switched_model = False
        for field, change in changes.items():
            if not isinstance(change, dict) or "value" not in change:
                raise Invalid("Invalid correction.")
            value = change["value"]
            if field == "model" and (not isinstance(value, str) or value not in BY_ID):
                raise Invalid("Choose a model from the price book.")
            if field == "qty":
                integer(value, "Quantity", 1, 999999)
            if field == "amount" and value is not None:
                integer(value, "Source amount", 0, 999999999999)
            if field == "category" and value is not None and value not in [p["category"] for p in PRODUCTS]:
                raise Invalid("Choose a catalog category.")
            if field in ("description", "english") and value is not None and (not isinstance(value, str) or len(value) > 500):
                raise Invalid("Enter a description of up to 500 characters.")
            key = f"{keys[field]}:{item}"
            row = con.execute("SELECT value FROM evidence_edits WHERE scope=? AND inquiry=? AND key=?",
                              (scope, inquiry, key)).fetchone()
            previous = json.loads(row[0]) if row else None
            if previous == value:
                continue
            if previous != change.get("expected"):
                abort(409, description="This line changed while you were editing.")
            evidence_edit(scope, {"inquiry": inquiry, "key": key, "value": value, "before": change.get("before", "")}, connection=con)
            if field == "model":
                switched_model = True
        if switched_model:
            # Other source tabs must derive their text from the newly selected entry as well.
            linked = {"category", "description:en", "description:es", "description:zh-CN", "description:zh-TW"}
            for prefix in linked.difference(keys[field] for field in changes):
                con.execute("DELETE FROM evidence_edits WHERE scope=? AND inquiry=? AND key=?",
                            (scope, inquiry, f"{prefix}:{item}"))


def edit_stock(scope,payload,actor="Alex Morgan"):
    key,qty,unit=payload.get("product"),payload.get("qty"),payload.get("unit")
    if key not in BY_ID: raise Invalid("Unknown SKU.")
    if qty is not None: integer(qty,"Stock",0,9999999)
    integer(unit,"Unit price",0,999999999)
    eta=payload.get("eta") or ""
    if eta:
        try: date.fromisoformat(eta)
        except (TypeError,ValueError): raise Invalid("Invalid arrival date.")
    with db() as con:
        old=con.execute("SELECT unit,qty,eta FROM inventory WHERE scope=? AND product=?",(scope,key)).fetchone()
        con.execute("INSERT OR REPLACE INTO inventory VALUES(?,?,?,?,?,?)",(scope,key,unit,qty,eta,timestamp()))
        event(con,scope,"inventory","stock",key+" "+dump(dict(old) if old else {}),key+" "+dump({"unit":unit,"qty":qty,"eta":eta}),actor)


def check_snapshot(con,scope,job):
    batch=con.execute("SELECT * FROM checks WHERE id=? AND scope=?",(job,scope)).fetchone()
    if not batch: abort(404)
    rows=[{"product":r["product"],"qty":r["need"],"status":r["status"],**(json.loads(r["result"]) if r["result"] else {})}
          for r in con.execute("SELECT * FROM check_rows WHERE job=? ORDER BY idx",(job,))]
    return {"id":job,"project":batch["project"],"created":batch["created"],"rows":rows,
            "done":sum(r["status"]!="pending" for r in rows),"total":len(rows)}


def begin_check(scope,payload):
    project,inquiry=payload.get("project"),str(payload.get("inquiry",""))[:100]
    raw=payload.get("rows")
    if not isinstance(raw,list) or not 1<=len(raw)<=800: raise Invalid("Select 1–800 items to verify.")
    rows=[(str(r.get("product",""))[:120],integer(r.get("qty"),"Quantity",1,999999)) for r in raw]
    signature=hashlib.sha256(dump(rows).encode()).hexdigest()
    with db() as con:
        con.execute("BEGIN IMMEDIATE")
        existing_project(con,scope,project)
        if inquiry.startswith(("I-","U-")) and not con.execute("SELECT 1 FROM assignments WHERE scope=? AND inquiry=? AND project=?",(scope,inquiry,project)).fetchone():
            abort(404,description="This inquiry is outside the selected project.")
        prev=con.execute("SELECT id FROM checks WHERE scope=? AND project=? AND inquiry=? AND signature=? ORDER BY created DESC LIMIT 1",
                         (scope,project,inquiry,signature)).fetchone()
        if prev and not payload.get("fresh"):
            active=check_snapshot(con,scope,prev["id"])
            if active["done"]<active["total"]:
                return active
        job=secrets.token_hex(12)
        con.execute("INSERT INTO checks VALUES(?,?,?,?,?,?)",(job,scope,project,inquiry,signature,timestamp()))
        con.executemany("INSERT INTO check_rows VALUES(?,?,?,?,?,NULL)",((job,i,p,n,"pending") for i,(p,n) in enumerate(rows)))
        event(con,scope,inquiry,"checkStart","",job+" · "+str(len(rows)),"Inventory service")
        return check_snapshot(con,scope,job)


def advance_checks():
    """Process an actual catalog and database read for each row before advancing progress."""
    with db() as con:
        waiting=con.execute("""
            SELECT * FROM (
                SELECT r.job,r.idx,r.product,r.need,b.scope,b.inquiry,
                       json_extract(i.payload,'$.floorPlan.room.priceSource') AS price_source,
                       row_number() OVER(PARTITION BY r.job ORDER BY r.idx) AS position,
                       count(*) OVER(PARTITION BY r.job) AS remaining
                FROM check_rows r JOIN checks b ON b.id=r.job
                LEFT JOIN intakes i ON i.scope=b.scope AND i.id=b.inquiry
                WHERE r.status='pending'
            ) WHERE position <= (remaining+23)/24
            ORDER BY position,job LIMIT 48""").fetchall()
        for task in waiting:
            product=BY_ID.get(task["product"])
            row=con.execute("SELECT unit,qty,eta,changed FROM inventory WHERE scope=? AND product=?",(task["scope"],task["product"])).fetchone()
            if not product or not row:
                status="unavailable"
                result={"unit":None,"onHand":None,"changed":None,"eta":""}
            else:
                qty=row["qty"]
                status="unknown" if qty is None else "out" if qty==0 else "short" if qty<task["need"] else "available"
                unit = product["priceCents"] if task["price_source"] == "pdf" else row["unit"]
                result={"unit":unit,"onHand":qty,"changed":row["changed"],"eta":row["eta"]}
            if status in ("short","out"):
                owner=con.execute("SELECT manufacturer FROM product_manufacturers WHERE scope=? AND product=?",(task["scope"],task["product"])).fetchone()
                result["manufacturerId"]=owner[0] if owner else ""
            result["checked"]=timestamp()
            updated=con.execute("UPDATE check_rows SET status=?,result=? WHERE job=? AND idx=? AND status='pending'",(status,dump(result),task["job"],task["idx"]))
            if updated.rowcount:
                event(con,task["scope"],task["inquiry"],"checkRow",task["product"]+" × "+str(task["need"]),dump(dict(status=status,**result)),"Inventory service")
