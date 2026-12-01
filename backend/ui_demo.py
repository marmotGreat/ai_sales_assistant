"""A local design-review scenario. Jobs run independently of the browser."""
import secrets
import sqlite3
import threading
import time
from io import BytesIO

from flask import Blueprint, abort, jsonify, request, send_file
from business import PRODUCTS, ROOM_MATERIALS, parse_request
from product_catalog import listing
import prototype_store as store
import prototype_threads as mail
import prototype_insights as insights
import supplier_delivery
import deepseek_client
import desk_records
import live_config
import live_mail
import customer_delivery


demo = Blueprint("ui_demo", __name__)
_lock = threading.Condition()
_sessions = {}
_worker = None

# The sample results are prebuilt; show receipt before publishing the result.
ARRIVALS = {"I-2407": -8, "I-2408": -5, "I-2409": -2, "I-2412": 300}


def advance(session, now):
    if session["live"] and not session.get("includeSamples"):return
    elapsed = now - session["startMono"]
    for key, arrival in ARRIVALS.items():
        if elapsed < arrival or session["stages"].get(key) == "ready":
            continue
        if key not in session["stages"]:
            stamp = round(session["startWall"] + arrival * 1000)
            session["stages"][key] = "received"
            session["events"][key] = {"received": stamp}
        if elapsed >= arrival + live_mail.RECOGNITION_WINDOW_MS / 1000:
            session["stages"][key] = "ready"
            events = session["events"][key]
            events["ready"] = events["received"] + live_mail.RECOGNITION_WINDOW_MS


def run_jobs():
    global _worker
    with _lock:
        while _sessions:
            now = time.monotonic()
            for token, session in list(_sessions.items()):
                if now - session["lastSeen"] >= 7200:
                    del _sessions[token]
                else:
                    advance(session, now)
            if _sessions:
                try:
                    store.advance_checks()
                except sqlite3.OperationalError:
                    pass  # The next worker tick retries outstanding rows.
                _lock.wait(timeout=.35)
        _worker = None


def snapshot(token, session, shared_scope=None):
    extra = {}
    data_scope = shared_scope or token
    if session["live"] or shared_scope:
        with store.db() as con:
            row = con.execute("SELECT version FROM desk_records WHERE scope=?", (data_scope,)).fetchone()
        extra = {"live":bool(session["live"] or shared_scope),"sharedDemo":bool(shared_scope),"includeSamples":live_config.publishes_demo_mailbox(),"inbox":live_mail.status(data_scope),"recordsVersion":row[0] if row else 0,
                 "deepseek":deepseek_client.configured()}
    return jsonify(token=token, start=session["startWall"], stages=dict(session["stages"]),
                   events={key: dict(value) for key, value in session["events"].items()},mail=mail.reply_counts(data_scope),**extra)


@demo.route("/api/ui-demo", methods=["GET", "POST"])
def design_scenario():
    global _worker
    live = live_config.live_workspace()
    action=request.args.get("action")
    if request.method == "GET" and request.args.get("catalog") == "1":
        return jsonify(products=listing(PRODUCTS), roomMaterials=ROOM_MATERIALS)
    if request.method == "POST" and request.args.get("action") == "parse":
        payload = request.get_json()
        return jsonify(parse_request(payload.get("text"), payload.get("mode") == "email"))
    shared_scope = store.private_scope() if live_config.shared_demo_view() else None
    if action:
        scope=request.headers.get("X-Prototype-Token","")
        if live_config.private_mode():
            allowed_scope = store.private_scope() if live else store.SAMPLE_SCOPE
            if scope != allowed_scope:abort(404)
        store.authenticated(scope)
        if shared_scope:
            scope = shared_scope
        if action in ("sync-inbox","mailbox-messages","mailbox-message","desk-records","draft-supplier","resolve-customer-send",
                      "email-approvals","submit-email","approve-email","discard-email") and not (live or shared_scope):abort(403)
        # Older open tabs can still poll or submit to the retired approval queue.
        if request.method=="GET" and action=="email-approvals":return jsonify(items=[])
        if request.method=="POST" and action in ("submit-email","approve-email","discard-email"):
            abort(410, description="This draft workflow has closed. Refresh the workspace to compose a new email.")
        if request.method=="GET" and action=="mailbox-messages":return jsonify(live_mail.messages(scope,request.args.get("before")))
        if request.method=="GET" and action=="mailbox-message":return jsonify(live_mail.original(scope,request.args.get("id")))
        if request.method=="GET" and action=="desk-records":
            with store.db() as con:return jsonify(desk_records.snapshot(con,scope))
        if request.method=="GET" and action=="workspace":
            result = store.workspace(scope)
            mailbox = supplier_delivery.account(scope)
            return jsonify(**result, supplierSender=mailbox.address if mailbox else "")
        if request.method=="GET" and action=="metrics":
            result=insights.records(scope)
            if live or shared_scope:
                address=live_mail.account()
                since=store.timestamp()-32*86_400_000
                with store.db() as con:
                    result["inbound"]=[live_mail.mailbox_entry(r,address) for r in con.execute("""SELECT rowid AS id,mid,state,received,inquiry,
                        json_extract(content,'$.subject') AS subject,json_extract(decision,'$.processed') AS processed,
                        json_extract(decision,'$.queuedAt') AS queuedAt,json_extract(decision,'$.started') AS started,
                        json_extract(decision,'$.durationMs') AS durationMs,json_extract(decision,'$.modelMs') AS modelMs,
                        json_extract(decision,'$.count') AS itemCount
                        FROM imap_mail WHERE scope=? AND account=?
                          AND (received>=? OR json_extract(decision,'$.processed')>=?) ORDER BY received DESC""",
                        (scope,address,since,since))]
            return jsonify(result)
        if request.method=="GET" and action=="shortages":
            return jsonify(checks=insights.shortage_checks(scope))
        if request.method=="GET" and action=="conversation":
            mailbox = live_mail.account() if shared_scope else None
            return jsonify(mail.conversation(scope,request.args.get("inquiry",""),mailbox=mailbox))
        if request.method=="GET" and action=="unlinked":
            return jsonify(messages=mail.pending(scope))
        if request.method=="GET" and action=="check":
            with store.db() as con:
                return jsonify(store.check_snapshot(con,scope,request.args.get("job")))
        if request.method!="POST": abort(405)
        payload=request.get_json()
        if not isinstance(payload,dict): abort(400)
        if action=="sync-inbox":
            live_mail.start(scope)
            return jsonify(accepted=True),202
        if action=="desk-records":return jsonify(desk_records.save(scope,payload))
        if action=="draft-supplier":return jsonify(supplier_delivery.draft(scope,payload))
        if action=="supplier-mailbox": return jsonify(supplier_delivery.configure(scope,payload))
        if action=="send-supplier": return jsonify(supplier_delivery.send(scope,payload))
        if action=="resolve-supplier-send": return jsonify(supplier_delivery.resolve(scope,payload))
        if action=="quote-file":
            data,name,mime=mail.quote_file(shared_scope or scope,payload)
            return send_file(BytesIO(data),mimetype=mime,as_attachment=True,download_name=name)
        if action=="receive-eml": return jsonify(mail.receive_eml(scope,payload))
        if action=="read-supplier-eml":
            message=mail.read_eml(payload)
            return jsonify({key:message[key] for key in ("sender","subject","body","mid","reply_to","refs","sentAt")})
        if action=="reply-demo":
            if live_config.private_mode():abort(403)
            return jsonify(mail.simulate(scope,payload))
        if action=="link-message": return jsonify(mail.manual_link(scope,payload))
        if action=="resolve-customer-send":return jsonify(customer_delivery.resolve(scope,payload))
        if action in ("ask-customer","record-outgoing"):
            company_delivery=live_config.private_mode() or (action=="record-outgoing" and payload.get("delivery")=="smtp")
            if company_delivery:supplier_delivery.local_only()
            deliver=customer_delivery.send if company_delivery else mail.outgoing
            return jsonify(deliver(scope,payload,"quote" if action=="record-outgoing" else "question"))
        if action=="apply-answer": return jsonify(mail.apply_answer(scope,payload))
        if action=="review-fields": return jsonify(insights.confirm(scope,payload))
        if action=="recognized":
            store.record_extraction(scope,payload)
            return jsonify(ok=True)
        if action=="correct-result":
            store.correct_result(scope,payload)
            return jsonify(ok=True)
        if action=="project": return jsonify(id=store.create_project(scope,payload.get("name")))
        if action=="room-order": return jsonify(id=store.room_order(scope,payload))
        if action=="assign-manufacturer": return jsonify(store.assign_manufacturer(scope,payload))
        if action=="assign": return jsonify(ok=True,project=store.assign(scope,payload))
        elif action=="import":
            ident=store.import_inquiry(scope,payload)
            return jsonify(id=ident,project=payload["project"])
        elif action=="evidence": store.evidence_edit(scope,payload)
        elif action=="stock": store.edit_stock(scope,payload)
        elif action=="check":
            batch=store.begin_check(scope,payload)
            with _lock: _lock.notify()
            return jsonify(batch)
        else: abort(404)
        return jsonify(ok=True)
    with _lock:
        if live_config.private_mode():
            token=store.private_scope() if live else store.SAMPLE_SCOPE
            if request.method=="GET" and request.args.get("token")!=token:abort(404)
            session=_sessions.get(token)
            if session is not None:
                session["lastSeen"]=time.monotonic()
                return snapshot(token,session,shared_scope)
            started=store.authenticated(token) if live else store.sample_started()
        elif request.method == "GET":
            token = request.args.get("token", "")
            session = _sessions.get(token)
            if session is not None:
                session["lastSeen"] = time.monotonic()
            return snapshot(token, session,shared_scope)
            started=store.authenticated(token)
        else:
            if len(_sessions) >= 256:
                abort(503, description="设计评审会话已满，请稍后重试。")
            token = secrets.token_urlsafe(24)
            started=store.start_space(token)
        now = time.monotonic()
        session = {"startMono": now-(store.timestamp()-started)/1000, "startWall": started, "lastSeen": now, "events": {}, "stages": {}, "live": live, "includeSamples":live_config.publishes_demo_mailbox()}
        advance(session, now)
        _sessions[token] = session
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=run_jobs, name="design-review-jobs", daemon=True)
            _worker.start()
        _lock.notify()
        return snapshot(token, session,shared_scope)
