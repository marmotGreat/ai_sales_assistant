import base64
from datetime import datetime
from email.message import EmailMessage
from email import policy
from email.parser import BytesParser
import json
import os
from collections import Counter
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from reportlab.platypus import LongTable

import prototype_insights as insights
import prototype_store as store
import prototype_threads as mail
import live_mail
from business import Invalid
from werkzeug.exceptions import Conflict, NotFound


class DashboardAndReplyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        db = patch.dict(os.environ, QUOTE_PROTOTYPE_DB=str(Path(self.tmp.name) / "solo.sqlite3"))
        db.start()
        self.addCleanup(db.stop)
        self.scope = "solo-prototype-test"
        store.start_space(self.scope)

    def test_unthreaded_email_can_be_filed_and_retried_without_duplicate_project(self):
        msg = EmailMessage()
        msg["Message-ID"] = "<new-inquiry@example.test>"
        msg["From"] = "buyer@example.test"
        msg["Subject"] = "Kitchen tables"
        msg.set_content("Please quote 4 work tables.")
        mail.receive_eml(self.scope, {"bytes":base64.b64encode(msg.as_bytes()).decode()})
        before = store.workspace(self.scope)
        item, = before["imported"]
        self.assertNotIn(item["id"], before["assignments"])
        store.record_extraction(self.scope, {"inquiry":item["id"], "count":1})
        store.evidence_edit(self.scope, {"inquiry":item["id"], "key":"qty:table", "value":4})
        with self.assertRaises(Conflict):
            store.assign(self.scope, {"inquiry":item["id"], "newProject":"Casa Norte"})
        self.assertEqual(mail.pending(self.scope)[0]["mid"], msg["Message-ID"])
        selection = {"inquiry":item["id"], "newProject":"Kitchen renovation"}
        project = store.assign(self.scope, selection)
        self.assertEqual(store.assign(self.scope, selection), project)
        with self.assertRaises(Conflict):
            store.assign(self.scope, {"inquiry":item["id"], "newProject":"Wrong project"})
        after = store.workspace(self.scope)
        self.assertEqual(after["assignments"][item["id"]], project)
        self.assertEqual(len(after["projects"]), len(before["projects"]) + 1)
        self.assertEqual(mail.pending(self.scope), [])
        self.assertEqual(mail.conversation(self.scope,item["id"])["root"], msg["Message-ID"])
        self.assertEqual(after["edits"][item["id"]]["qty:table"], 4)
        self.assertEqual([e["action"] for e in after["history"][item["id"]]], ["aiExtract","confirm","assign"])

    def test_filing_a_queued_email_during_extraction_keeps_manual_assignment(self):
        address = "sales@example.test"
        msg = dict(mid="<arrived@example.test>", sender="buyer@example.test", subject="New branch", body="Quote 4 tables",
                   docs=[], reply_to="", refs=[], received=store.timestamp())
        payload = store.dump(msg)
        with store.db() as con:
            con.execute("INSERT INTO imap_mail(scope,account,mid,received,content) VALUES(?,?,?,?,?)",
                        (self.scope,address,msg["mid"],msg["received"],payload))
        item, = store.workspace(self.scope)["imported"]
        with patch.object(live_mail, "account", return_value=address):
            message, = live_mail.messages(self.scope,None)["messages"]
        self.assertEqual((message["state"],message["inquiry"]), ("queued",item["id"]))
        extract = live_mail.mail_extraction.extract
        def file_during_extraction(account, message):
            store.assign(self.scope, {"inquiry":item["id"], "project":"P-2401"})
            return extract(account, message)
        with patch.object(live_mail.mail_extraction, "extract", side_effect=file_during_extraction):
            live_mail.extract_one(self.scope,address,{"content":payload})
        for _ in range(2):
            store.record_extraction(self.scope, {"inquiry":item["id"],"count":1})
        after = store.workspace(self.scope)
        self.assertEqual([m["id"] for m in after["imported"]], [item["id"]])
        self.assertEqual(after["assignments"][item["id"]], "P-2401")
        self.assertEqual([e["action"] for e in after["history"][item["id"]]], ["receive","assign","aiExtract"])

    def test_room_equipment_order_keeps_scale_project_and_counts_on_retry(self):
        project = store.create_project(self.scope, "North kitchen")
        sku = "MET-WTH-2430"
        room = {"width": 240, "depth": 360, "door": "bottom", "position": 0.5}
        items = [{"key": str(i), "product": sku, "x": i * 36, "y": 12, "rotation": i * 90} for i in range(2)]
        data = {"project": project, "room": room, "items": items, "language": "zh-CN"}
        ident = store.room_order(self.scope, data)
        self.assertEqual(ident, store.room_order(self.scope, {**data, "language": "es"}))
        workspace = store.workspace(self.scope)
        order, = workspace["imported"]
        self.assertEqual(order["floorPlan"], {"room": room, "items": items})
        self.assertEqual((order["projectId"], order["project"], order["qty"]), (project, "North kitchen", 2))
        self.assertEqual(workspace["assignments"][ident], project)
        self.assertEqual(order["docs"][0]["text"], sku + " × 2")
        self.assertEqual([e["action"] for e in workspace["history"][ident]], ["layout"])
        for invalid in ([], [{**items[0], "product": "UNKNOWN-SKU"}]):
            with self.assertRaises(Invalid):
                store.room_order(self.scope, {**data, "items": invalid})
        with self.assertRaises(NotFound):
            store.room_order(self.scope, {**data, "project": "unavailable"})
        large = store.room_order(self.scope, {**data, "room": {**room, "width": 1800, "depth": 96},
                                              "items": [{**items[0], "x": 1500}]})
        self.assertNotEqual(large, ident)

    def test_furnished_rooms_use_catalog_prices_and_current_stock(self):
        path = Path(__file__).resolve().parents[1] / "shared" / "room-presets.json"
        presets = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(set(presets), {"cafe", "diner", "grill"})
        sku = "MET-WTH-2430"
        store.edit_stock(self.scope, {"product": sku, "qty": 1, "unit": 19900, "eta": "2027-01-10"})
        project = "P-2401"
        for key, preset in presets.items():
            with self.subTest(room=key):
                room = dict(width=preset["widthFt"] * 12, depth=preset["depthFt"] * 12, door="bottom",
                            position=0.5, template=key, priceSource="pdf")
                items = [dict(item, key=str(i), rotation=item.get("rotation", 0)) for i, item in enumerate(preset["items"])]
                self.assertEqual(len(items), {"cafe": 4, "diner": 4, "grill": 5}[key])
                room["furniture"] = [dict(product="table-four", key="dining", x=30, y=90, rotation=0)]
                if key == "cafe":
                    furniture_only = store.room_order(self.scope, dict(project=project, room=room, items=[]))
                    saved = next(q for q in store.workspace(self.scope)["imported"] if q["id"] == furniture_only)
                    self.assertEqual(saved["qty"], 6)
                    self.assertIn("LX-CH-BCH × 4", saved["docs"][0]["text"])
                room["furniture"] = [dict(item, key="seat-"+str(i), rotation=item.get("rotation", 0))
                                     for i, item in enumerate(preset["furniture"])]
                furniture_counts = Counter()
                for piece in room["furniture"]:
                    furniture_counts.update(store.FURNITURE[piece["product"]]["materials"])
                items.extend(dict(product=sku, key="added-"+str(i), x=30+i*65, y=220, rotation=0) for i in range(2))
                counts = Counter(item["product"] for item in items)
                counts.update(furniture_counts)
                self.assertGreater(counts[sku], 1)
                for item in items:
                    product = store.BY_ID[item["product"]]
                    self.assertTrue(product["placeable"])
                    width, depth = product["widthIn"], product["depthIn"]
                    if item["rotation"] % 180:
                        width, depth = depth, width
                    self.assertLessEqual(item["x"] + width, room["width"])
                    self.assertLessEqual(item["y"] + depth, room["depth"])
                inquiry = store.room_order(self.scope, dict(project=project, room=room, items=items))
                rows = [dict(product=product, qty=qty) for product, qty in counts.items()]
                job = store.begin_check(self.scope, dict(project=project, inquiry=inquiry, rows=rows))
                for _ in rows:
                    store.advance_checks()
                with store.db() as con:
                    checked = store.check_snapshot(con, self.scope, job["id"])["rows"]
                self.assertEqual({r["product"]: r["unit"] for r in checked},
                                 {product: store.BY_ID[product]["priceCents"] for product in counts})
                table = next(r for r in checked if r["product"] == sku)
                self.assertEqual((table["onHand"], table["status"], table["eta"]), (1, "short", "2027-01-10"))
        manual = store.begin_check(self.scope, dict(project=project, inquiry="I-2401", rows=[dict(product=sku, qty=1)]))
        store.advance_checks()
        with store.db() as con:
            self.assertEqual(store.check_snapshot(con, self.scope, manual["id"])["rows"][0]["unit"], 19900)

    def test_shortage_register_uses_last_check_per_order_sku_and_shanghai_day(self):
        sku="MET-WT-2430"
        end=int(datetime.fromisoformat("2026-11-29T23:59:59+08:00").timestamp()*1000)
        author=store.assign_manufacturer(self.scope,{"name":"Register test","products":{sku:""}})
        def measure(when,need,project="P-2402",inquiry="I-2402"):
            with patch.object(store,"timestamp",return_value=when):
                store.begin_check(self.scope,dict(project=project,inquiry=inquiry,rows=[dict(product=sku,qty=need)],fresh=True))
                store.advance_checks()
        measure(end-1000,30)
        measure(end,400)
        measure(end+1000,50)
        measure(end+1001,20)
        measure(end+1002,25,"P-2401","I-2401")
        rows=insights.shortage_checks(self.scope)
        self.assertEqual([(25,20,author["id"]),(400,20,author["id"])],[(r["needed"],r["onHand"],r["manufacturerId"]) for r in rows])
        self.assertEqual([],insights.shortage_checks("another-scope"))

    def test_first_review_is_idempotent_and_separates_missing_predictions(self):
        def field(kind, raw, value):
            return dict(item="MET-WTH-2430", field=kind, proposed=raw, confirmed=value, anchor={"tab":0,"anchor":"p1"})
        payload = dict(inquiry="I-2401",fields=[field("sku","MET-WTH-2430","MET-WTH-2430"),field("qty",None,10)])
        self.assertEqual(2, insights.confirm(self.scope, payload)["added"])
        payload["fields"][1]["confirmed"] = 12
        self.assertEqual(0, insights.confirm(self.scope, payload)["added"])
        rows = insights.records(self.scope)["reviews"]
        self.assertEqual(2, len(rows))
        self.assertEqual(10, next(r for r in rows if r["field"]=="qty")["confirmed"])
        self.assertEqual(1, sum(r["proposed"] is not None for r in rows))
        self.assertEqual([], insights.records("another-workspace")["reviews"])

    def test_check_time_and_exceptions_use_completed_rows(self):
        store.begin_check(self.scope, dict(inquiry="I-2401",project="P-2401",rows=[
            {"product":"MET-WTH-2430","qty":20},{"product":"MET-UBS-118","qty":1}]))
        self.assertIsNone(insights.records(self.scope)["checks"][0]["finish"])
        store.advance_checks()
        self.assertEqual(1, insights.records(self.scope)["checks"][0]["done"])
        store.advance_checks()
        row=insights.records(self.scope)["checks"][0]
        self.assertEqual((2,1),(row["done"],row["exceptions"]))
        self.assertGreaterEqual(row["finish"], row["created"])

    def test_line_correction_is_atomic_and_preserves_source_and_catalog(self):
        inquiry = store.import_inquiry(self.scope, dict(project="P-2401", text="Please quote 4 MET-WTH-2430.", files=[]))
        common = dict(inquiry=inquiry, item="MET-WTH-2430", tab=0, language="en")
        def change(value, before=None, expected=None):
            return dict(value=value, before=before, expected=expected)
        request = dict(common, changes={"qty": change(7,4), "model": change("MET-WT-2430","MET-WTH-2430"),
                                        "description": change("Prep table"), "amount": change(120035)})
        store.correct_result(self.scope, request)
        store.correct_result(self.scope, request)
        with self.assertRaises(Conflict):
            store.correct_result(self.scope, dict(common, changes={"description":change("Different", expected="Prep table"),
                                                                  "qty":change(5, expected=4)}))
        with self.assertRaises(Invalid):
            store.correct_result(self.scope, dict(common, changes={"qty":change(5,expected=7), "model":change("UNKNOWN")}))
        data = store.workspace(self.scope)
        edits = data["edits"][inquiry]
        self.assertEqual((7, "MET-WT-2430", "Prep table", 120035), tuple(edits[k+":MET-WTH-2430"] for k in ("qty","sku","description:en","sourceAmount:0")))
        self.assertEqual("Please quote 4 MET-WTH-2430.", data["imported"][0]["docs"][0]["text"])
        self.assertEqual(40200,data["stock"]["MET-WT-2430"]["unit"])
        self.assertEqual(4,sum(e["action"]=="confirm" for e in data["history"][inquiry]))

    def test_add_and_remove_result_rows_survive_reopen_and_retry(self):
        inquiry = store.import_inquiry(self.scope, dict(project="P-2401", text="Please quote 2 FLO-410.", files=[]))
        common = dict(inquiry=inquiry, tab=0, sheet=0, language="en")
        item = "MANUAL:" + "F"*32
        add = dict(common, operation="add", item=item, model="MET-UBGR-243", qty=3)
        store.correct_result(self.scope, add)
        store.correct_result(self.scope, add)
        with self.assertRaises(Conflict):
            store.correct_result(self.scope, dict(add, qty=4))
        with self.assertRaises(Invalid):
            store.correct_result(self.scope, dict(add, item="MANUAL:"+"E"*32, sheet=1))
        before = store.workspace(self.scope)
        self.assertEqual(before["edits"][inquiry]["row:"+item], dict(tab=0,sheet=0,model="MET-UBGR-243",qty=3))
        store.correct_result(self.scope, dict(common, item=item, changes={"qty":{"value":5,"expected":None}}))
        for key in (item, "FLO-410"):
            remove = dict(common, operation="remove", item=key)
            store.correct_result(self.scope, remove)
            store.correct_result(self.scope, remove)
        with self.assertRaises(Conflict):
            store.correct_result(self.scope, add)
        with self.assertRaises(Conflict):
            store.correct_result(self.scope, dict(common,item=item,changes={"qty":{"value":6,"expected":5}}))
        after = store.workspace(self.scope)
        self.assertIs(after["edits"][inquiry]["row:FLO-410"], False)
        self.assertIs(after["edits"][inquiry]["row:"+item], False)
        self.assertEqual(after["imported"], before["imported"])
        self.assertEqual(sum(e["action"]=="confirm" for e in after["history"][inquiry]), 4)

    def test_model_switch_replaces_catalog_fields_across_languages(self):
        inquiry = store.import_inquiry(self.scope, dict(project="P-2401", text="2 Liquor Displays", files=[]))
        item = "LIQUOR DISPLAYS"
        request = dict(inquiry=inquiry, item=item, tab=0, language="zh-CN")
        old = {"description:es": "Descripción anterior", "category": "Underbar Equipment", "qty": 2}
        for prefix, value in old.items():
            store.evidence_edit(self.scope, dict(inquiry=inquiry, key=f"{prefix}:{item}", value=value))
        update = dict(request, expectedModel=None, changes={
            "model": {"value": "MET-WTH-2430", "expected": None},
            "description": {"value": "重型工作台", "expected": None}})
        store.correct_result(self.scope, update)
        store.correct_result(self.scope, update)
        edits = store.workspace(self.scope)["edits"][inquiry]
        self.assertEqual((edits["sku:"+item], edits["description:zh-CN:"+item], edits["qty:"+item]),
                         ("MET-WTH-2430", "重型工作台", 2))
        self.assertNotIn("description:es:"+item, edits)
        self.assertNotIn("category:"+item, edits)
        with self.assertRaises(Conflict):
            store.correct_result(self.scope, dict(request, expectedModel=None,
                changes={"description": {"value": "Stale model text", "expected": "重型工作台"}}))

    def test_supplier_import_decodes_thread_headers_without_creating_customer_mail(self):
        message = EmailMessage()
        message["From"] = "Factory <stock@example.test>"
        message["Subject"] = "Re: availability"
        message["Message-ID"] = "<supplier-reply@example.test>"
        message["References"] = "<inquiry@example.test>"
        message["In-Reply-To"] = "<inquiry@example.test>"
        message["Date"] = "Mon, 07 Dec 2026 08:00:00 +0800"
        message.set_content("FLO-305PT 可供 0 件。")
        message.add_attachment(b"unused", maintype="application", subtype="octet-stream", filename="stock.xlsx")
        before = mail.reply_counts(self.scope)
        decoded = mail.read_eml({"bytes": base64.b64encode(message.as_bytes()).decode()})
        self.assertEqual("stock@example.test", decoded["sender"])
        self.assertEqual(["<inquiry@example.test>"], decoded["refs"])
        self.assertEqual("<inquiry@example.test>", decoded["reply_to"])
        self.assertEqual(message["Date"].datetime.timestamp()*1000, decoded["sentAt"])
        self.assertEqual([], decoded["docs"])
        self.assertIn("可供 0 件", decoded["body"])
        self.assertEqual(before, mail.reply_counts(self.scope))

    def test_manufacturer_links_use_explicit_ids_and_commit_the_batch_together(self):
        sku, second, third = "FLO-305PT", "MET-UBS-118", "MET-WS-1448"
        self.assertEqual({}, store.workspace(self.scope)["productManufacturers"])
        registered=store.assign_manufacturer(self.scope,{"name":"Factory One","products":{sku:"",second:""}})
        self.assertEqual(registered,store.assign_manufacturer(self.scope,{"name":"factory  one","products":{sku:""}}))
        with self.assertRaises(Conflict):
            store.assign_manufacturer(self.scope,{"name":"factory one","products":{third:""}})
        other=store.assign_manufacturer(self.scope,{"name":"Factory Two","products":{third:""}})
        self.assertNotEqual(registered["id"],other["id"])
        with self.assertRaises(Conflict):
            store.assign_manufacturer(self.scope,{"id":other["id"],"products":{sku:registered["id"],second:""}})
        links=store.workspace(self.scope)["productManufacturers"]
        self.assertEqual({sku:registered["id"],second:registered["id"],third:other["id"]},links)
        self.assertEqual({},store.workspace("separate-workspace")["productManufacturers"])

    def test_eml_references_exact_historical_quote_and_duplicate_delivery(self):
        eml=EmailMessage()
        eml["From"]="customer@example.com";eml["Subject"]="Updated order"
        eml["References"]="<q-1011@lx-prototype.local>"
        eml["Message-ID"]="<one-reply@example.com>"
        eml.set_content("Please change the quantity to 8.")
        payload={"bytes":base64.b64encode(eml.as_bytes()).decode()}
        a=mail.receive_eml(self.scope,payload)
        self.assertEqual(("I-2411","References","<q-1011@lx-prototype.local>"),(a["inquiry"],a["method"],a["parent"]))
        self.assertEqual(a["mid"], mail.receive_eml(self.scope,payload)["mid"])
        self.assertEqual(1, mail.reply_counts(self.scope)["byInquiry"]["I-2411"]["count"])
        self.assertEqual(1, next(m for m in mail.conversation(self.scope,"I-2411")["messages"] if m["kind"]=="quote")["snapshot"]["version"])
        del eml["References"];eml.replace_header("Message-ID","<two-reply@example.com>")
        b=mail.receive_eml(self.scope,{"bytes":base64.b64encode(eml.as_bytes()).decode()})
        self.assertIsNone(b["inquiry"])
        mail.manual_link(self.scope,dict(mid=b["mid"],inquiry="I-2411",parent=a["parent"]))
        self.assertEqual(0,mail.reply_counts(self.scope)["unlinked"])
        self.assertEqual(8,len(store.workspace(self.scope)["projects"]))

    def test_quote_uses_selected_catalog_variant_and_buyer_discount(self):
        result=store.begin_check(self.scope, dict(project="P-2401", inquiry="I-2401",
            rows=[{"product":"MET-WT-2430","qty":10},{"product":"MET-UBS-118","qty":2}]))
        store.advance_checks()
        store.advance_checks()
        payload=dict(inquiry="I-2401", job=result["id"], body="Cotización acordada.",
                     quote={"id":"Q-SALES-001","buyer":"dealer","discount":30})
        snapshot=mail.outgoing(self.scope,payload,"quote")["snapshot"]
        self.assertEqual(380940,snapshot["total"])
        self.assertEqual(("dealer",30),(snapshot["buyer"],snapshot["discount"]))
        self.assertEqual({"MET-WT-2430","MET-UBS-118"},{r["product"] for r in snapshot["rows"]})
        self.assertEqual(snapshot,mail.outgoing(self.scope,payload,"quote")["snapshot"])

    def test_quotation_replies_to_the_incoming_customer_with_the_edited_body(self):
        inquiry="I-2402"
        with store.db() as con:
            root=mail.ensure_root(con,self.scope,inquiry)
            for stamp,sender in enumerate(("Buyer <buyer@example.test>",mail.MAILBOX),root["stamp"]+1):
                mail.put(con,self.scope,"<"+str(stamp)+"@example.test>",inquiry,"in","reply",sender,"Re: tables","Please reply.",stamp=stamp)
        job=store.begin_check(self.scope,dict(inquiry=inquiry,project="P-2402",rows=[{"product":"MET-WTH-2430","qty":2}]))["id"]
        store.advance_checks()
        payload=dict(inquiry=inquiry,job=job,body="Dear Customer,\n\n請查收報價單。\n",quote={"id":"Q-EDITED","discount":0,"replyLanguage":"zh-TW"})
        with self.assertRaises(Conflict):mail.outgoing(self.scope,dict(payload,to=mail.MAILBOX),"quote")
        for sent in (False,True):
            if sent:
                result=mail.outgoing(self.scope,payload,"quote")
                self.assertEqual(result["snapshot"]["recipient"],"buyer@example.test")
                self.assertEqual(result["snapshot"]["replyLanguage"],"zh-TW")
                self.assertEqual(result["body"],payload["body"])
            raw=mail.quote_file(self.scope,dict(payload,format="eml",sent=sent))[0]
            msg=BytesParser(policy=policy.default).parsebytes(raw)
            self.assertEqual(str(msg["To"]),"buyer@example.test")
            self.assertEqual(msg.get_body().get_content().replace("\r\n","\n"),payload["body"])

    def test_attachment_uses_catalog_description_and_customer_model_for_each_variant(self):
        models=["LIT-AEHP36-ISDD","LIT-AEHP36-ISDD#2"]
        quote={"id":"Q-SPECS","discount":10,"rows":[{"product":key,"qty":2,"unit":100,"description":"unverified"} for key in models]}
        with store.db() as con:
            root=mail.ensure_root(con,self.scope,"I-2401")
            snapshot=mail.quote_snapshot(con,self.scope,root,quote,None,draft=True)
        rows=snapshot["rows"]
        self.assertEqual([store.BY_ID[key]["name"] for key in models],[r["name"] for r in rows])
        self.assertEqual([store.BY_ID[key]["detail"] for key in models],[r["description"] for r in rows])
        self.assertEqual([store.BY_ID[key]["category"] for key in models],[r["category"] for r in rows])
        self.assertNotEqual(rows[0]["description"],rows[1]["description"])
        self.assertEqual([models[0],models[0]],[r["modelId"] for r in rows])
        self.assertEqual(360,snapshot["total"])

    def test_reply_pdf_and_internal_preview_use_distinct_columns_for_the_same_quote(self):
        keys = ["LIT-AEHP36-ISDD", "LIT-AEHP36-ISDD#2"]
        quote = {"id":"Q-REPLY-COLUMNS", "discount":10, "replyLanguage":"en",
                 "rows":[{"product":key,"qty":2,"unit":100} for key in keys]}
        args = {"inquiry":"I-2401", "quote":quote, "body":"Dear Customer,"}
        with patch("quote_pdf.LongTable", wraps=LongTable) as table:
            attachment = mail.quote_file(self.scope,args)[0]
            header, *lines = table.call_args.args[0]
            self.assertEqual(["Product name","Specifications","Qty","Net amount"],list(header))
            for key,line in zip(keys,lines):
                product = store.BY_ID[key]
                self.assertEqual([product["name"],product["detail"],"2","$1.80"],
                                 [line[0].getPlainText(),line[1].getPlainText(),line[2],line[3][0].getPlainText()])
            internal = mail.quote_file(self.scope,dict(args,preview=True))[0]
            header, *lines = table.call_args.args[0]
            self.assertEqual(6,len(header))
            self.assertEqual([keys[0],keys[0]],[line[2].getPlainText() for line in lines])
        self.assertNotEqual(internal,attachment)
        for preview in (False,True):
            eml = mail.quote_file(self.scope,dict(args,format="eml",preview=preview))[0]
            message = BytesParser(policy=policy.default).parsebytes(eml)
            self.assertEqual(attachment,next(message.iter_attachments()).get_payload(decode=True))

    def test_pdf_is_the_actual_replayable_mail_attachment(self):
        job=store.begin_check(self.scope,dict(inquiry="I-2401",project="P-2401",
            rows=[{"product":"MET-WTH-2430","qty":2}]))["id"]
        store.advance_checks()
        args=dict(inquiry="I-2401",job=job,body="Adjuntamos la cotización.",
                  quote={"id":"Q-PDF-001","created":1795900000000,"discount":10})
        pdf,name,mime=mail.quote_file(self.scope,args)
        self.assertEqual(("Q-PDF-001.pdf","application/pdf"),(name,mime))
        self.assertTrue(pdf.startswith(b"%PDF-"))
        def read_eml(sent):
            wire,filename,kind=mail.quote_file(self.scope,dict(args,format="eml",sent=sent))
            self.assertEqual(("Q-PDF-001.eml","message/rfc822"),(filename,kind))
            msg=BytesParser(policy=policy.default).parsebytes(wire)
            parts=list(msg.iter_attachments())
            self.assertEqual(1,len(parts))
            self.assertEqual((name,mime,pdf),(parts[0].get_filename(),parts[0].get_content_type(),parts[0].get_payload(decode=True)))
            self.assertEqual(args["body"],msg.get_body().get_content().strip())
            self.assertEqual("<i-2401@customers.example>",msg["In-Reply-To"])
            return msg,wire
        self.assertEqual("1",read_eml(False)[0]["X-Unsent"])
        with patch("prototype_threads.render_quote",side_effect=RuntimeError("PDF error")), self.assertRaises(RuntimeError):
            mail.outgoing(self.scope,args,"quote")
        self.assertFalse(any(m["kind"]=="quote" for m in mail.conversation(self.scope,"I-2401")["messages"]))
        sent=mail.outgoing(self.scope,args,"quote")
        self.assertEqual(name,sent["attachments"][0]["filename"])
        self.assertEqual(sent["mid"],mail.outgoing(self.scope,args,"quote")["mid"])
        message,wire=read_eml(True)
        self.assertIsNone(message["X-Unsent"])
        self.assertEqual(sent["mid"],message["Message-ID"])
        store.edit_stock(self.scope,dict(product="MET-WTH-2430",qty=1,unit=99900))
        with patch("prototype_threads.render_quote",return_value=b"updated template") as render:
            args_preview=dict(args,sent=True,preview=True,quote={"id":"Q-PDF-001","discount":0})
            self.assertEqual(b"updated template",mail.quote_file(self.scope,args_preview)[0])
            render.assert_called_once_with(sent["snapshot"],internal_preview=True)
        with patch("prototype_threads.render_quote",side_effect=AssertionError("A sent file must be immutable")):
            self.assertEqual(pdf,mail.quote_file(self.scope,dict(args,sent=True))[0])
            self.assertEqual(wire,read_eml(True)[1])
        other="other-pdf-workspace"
        store.start_space(other)
        with self.assertRaises(NotFound):
            mail.quote_file(other,dict(args,sent=True))
        for preview in (False,True):
            with self.assertRaises(Conflict):
                mail.quote_file(self.scope,dict(args,inquiry="I-2402",sent=True,preview=preview))

    def test_preview_supports_older_sent_rows_without_catalog_fields_or_header(self):
        request={"inquiry":"I-2411","quote":{"id":"Q-1011"},"sent":True,"preview":True}
        self.assertTrue(mail.quote_file(self.scope,request)[0].startswith(b"%PDF-"))
        with store.db() as con:
            self.assertIsNone(con.execute("SELECT 1 FROM quote_mail_files WHERE scope=?",(self.scope,)).fetchone())
