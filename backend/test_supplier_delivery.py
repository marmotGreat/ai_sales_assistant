import os
import smtplib
import tempfile
import unittest
from contextlib import ExitStack, nullcontext
from pathlib import Path
from unittest.mock import Mock, patch

from flask import Flask
from werkzeug.exceptions import BadGateway, Conflict, Forbidden
from business import Invalid
import prototype_store as store
import supplier_delivery as delivery


class SupplierDeliveryTest(unittest.TestCase):
    def setUp(self):
        resources=ExitStack()
        self.addCleanup(resources.close)
        folder = resources.enter_context(tempfile.TemporaryDirectory())
        resources.enter_context(patch.dict(os.environ,QUOTE_PROTOTYPE_DB=str(Path(folder)/"mail.sqlite3")))
        app = Flask(__name__)
        resources.enter_context(app.test_request_context(base_url="http://localhost",environ_base={"REMOTE_ADDR":"127.0.0.1"}))
        self.app = app
        self.scope = "supplier-local-test"
        store.start_space(self.scope)
        self.client = Mock()
        resources.enter_context(patch.object(delivery,"connection",side_effect=lambda box:nullcontext(self.client)))
        resources.enter_context(patch.dict(delivery._accounts,clear=True))
        self.box = dict(address="sales@example.test",host="smtp.example.test",port=465,security="tls",password="example-credential")
        delivery.configure(self.scope,self.box)
        batch = store.begin_check(self.scope,dict(project="P-2401",inquiry="I-2401",rows=[dict(product="FLO-305PT",qty=10)]))
        store.advance_checks()
        self.mail = dict(project="P-2401",inquiry="I-2401",job=batch["id"],to="supplier@example.test",subject="已编辑的询货",
                         body="您好！\n请确认周五交期。",lines=[dict(product="FLO-305PT",needed=10,onHand=5)])
        self.mail["from"] = self.box["address"]
        self.mail["manufacturer"] = store.assign_manufacturer(self.scope,{"name":"A Supply","products":{"FLO-305PT":""}})["id"]

    def test_drafts_and_deliveries_use_only_the_confirmed_supplier_and_shortfall(self):
        skus = ["FLO-410","MET-WS-1424","MET-WTH-3048"]
        rows = [{"product":sku,"qty":qty} for sku,qty in zip(skus,[40,40,20])]
        for sku in skus:
            store.edit_stock(self.scope,{"product":sku,"unit":store.BY_ID[sku]["priceCents"],"qty":10})
        job = store.begin_check(self.scope,{"project":"P-2401","inquiry":"I-2401","rows":rows})
        for _ in rows: store.advance_checks()
        lines = [{"product":row["product"],"needed":row["qty"],"onHand":10} for row in rows]
        data = {**self.mail,"job":job["id"],"lines":lines,"language":"en"}
        with patch.object(delivery.deepseek_client,"json_chat",return_value={"subject":"Availability","opening":"Hello","closing":"Thanks"}) as model:
            for action in (delivery.draft,delivery.send):
                with self.assertRaises(Invalid): action(self.scope,{**data,"manufacturer":""})
                with self.assertRaises(Conflict): action(self.scope,data)
            owner_a = self.mail["manufacturer"]
            store.assign_manufacturer(self.scope,{"id":owner_a,"products":{skus[0]:"",skus[2]:""}})
            owner_b = store.assign_manufacturer(self.scope,{"name":"B Supply","products":{skus[1]:""}})["id"]
            for action in (delivery.draft,delivery.send):
                with self.assertRaises(Conflict): action(self.scope,data)
            model.assert_not_called()
            self.client.send_message.assert_not_called()
            for owner,group,to in [(owner_a,[lines[0],lines[2]],"a@example.test"),(owner_b,[lines[1]],"b@example.test")]:
                payload = {**data,"manufacturer":owner,"lines":group,"to":to}
                draft = delivery.draft(self.scope,payload)
                item_lines = [line for line in draft["body"].splitlines() if " × " in line]
                self.assertEqual(len(group),len(item_lines))
                for line,item in zip(item_lines,group):
                    product = store.BY_ID[item["product"]]
                    self.assertEqual(f"{product['name']} · {product['detail']} × {item['needed']-item['onHand']}",line)
                expected = "Stock inquiry · Goose-Neck Wall-mounted Faucet +1 more" if owner==owner_a else "Stock inquiry · Wall Shelf"
                self.assertEqual(expected,draft["subject"])
                receipt = delivery.send(self.scope,{**payload,**draft})
                self.assertEqual((owner,to,group),(receipt["manufacturer"]["id"],receipt["to"],receipt["lines"]))
                message = self.client.send_message.call_args.args[0]
                self.assertEqual(to,str(message["To"]))
                self.assertEqual(expected,str(message["Subject"]))
                self.assertEqual(draft["body"],message.get_content().strip())
                visible = str(message["Subject"]) + "\n" + message.get_content()
                for sku in skus:
                    self.assertNotIn(sku,visible)
                    if sku not in {row["product"] for row in group}:
                        self.assertNotIn(store.BY_ID[sku]["name"],visible)
            self.assertEqual(2,self.client.send_message.call_count)

    def test_model_prose_cannot_reinsert_a_catalog_code_into_the_draft(self):
        with patch.object(delivery.deepseek_client,"json_chat",return_value={
                "opening":"Please check MET-WS-1424 for our site.","closing":"Please provide the SKU."}):
            mail = delivery.draft(self.scope,{**self.mail,"language":"en"})
        text = mail["subject"] + "\n" + mail["body"]
        for code in ("FLO-305PT","MET-WS-1424","SKU"):
            self.assertNotIn(code,text)
        self.assertIn(store.BY_ID["FLO-305PT"]["detail"],text)

    def test_supplier_reassignment_invalidates_an_open_draft(self):
        sku = self.mail["lines"][0]["product"]
        current = self.mail["manufacturer"]
        store.assign_manufacturer(self.scope,{"name":"New supplier","products":{sku:current}})
        with self.assertRaises(Conflict): delivery.send(self.scope,self.mail)
        self.client.send_message.assert_not_called()

    def test_accepted_message_is_archived_once_with_actual_edits(self):
        receipt = delivery.send(self.scope,self.mail)
        self.assertEqual(receipt,delivery.send(self.scope,self.mail))
        self.client.send_message.assert_called_once()
        message = self.client.send_message.call_args.args[0]
        self.assertEqual(receipt["messageId"],message["Message-ID"])
        self.assertEqual(self.mail["body"]+"\n",message.get_content())
        self.assertEqual((self.mail["subject"],self.mail["to"],self.mail["from"]),tuple(str(message[k]) for k in ("Subject","To","From")))
        state = store.workspace(self.scope)
        self.assertEqual({receipt["messageId"]:receipt},state["supplierDeliveries"])
        self.assertEqual(1,sum(e["action"]=="supplierSent" for e in state["history"]["I-2401"]))
        self.assertNotIn(self.box["password"],str(state))
        with self.assertRaises(Conflict):
            delivery.send(self.scope,{**self.mail,"subject":"Another mail"})

    def test_each_inquiry_can_contact_the_same_supplier_about_the_same_model(self):
        first = delivery.send(self.scope, self.mail)
        inquiry = "I-next"
        with store.db() as con:
            con.execute("INSERT INTO assignments VALUES(?,?,?)", (self.scope, inquiry, self.mail["project"]))
        job = store.begin_check(self.scope, dict(project=self.mail["project"], inquiry=inquiry,
                                                 rows=[dict(product="FLO-305PT", qty=10)]))
        store.advance_checks()
        second = delivery.send(self.scope, {**self.mail, "inquiry": inquiry, "job": job["id"]})
        self.assertNotEqual(first["messageId"], second["messageId"])
        self.assertEqual(self.client.send_message.call_count, 2)

    def test_rejection_can_retry_and_unknown_result_requires_resolution(self):
        self.client.send_message.side_effect=smtplib.SMTPRecipientsRefused({self.mail["to"]:(550,b"no")})
        with self.assertRaises(BadGateway): delivery.send(self.scope,self.mail)
        self.assertEqual({},store.workspace(self.scope)["supplierDeliveries"])
        self.client.send_message.side_effect=smtplib.SMTPServerDisconnected("lost response")
        with self.assertRaises(BadGateway): delivery.send(self.scope,self.mail)
        pending=store.workspace(self.scope)["unresolvedSupplierMail"]
        self.assertEqual(1,len(pending))
        with self.assertRaises(Conflict): delivery.send(self.scope,self.mail)
        self.assertEqual(2,self.client.send_message.call_count)
        delivery.resolve(self.scope,{"id":pending[0]["messageId"],"accepted":False})
        self.client.send_message.side_effect=None
        self.assertEqual("smtp",delivery.send(self.scope,self.mail)["delivery"])

    def test_invalid_scope_changed_stock_and_missing_account_do_not_transmit(self):
        with self.assertRaises(Conflict):
            delivery.send(self.scope,{**self.mail,"project":"P-2402"})
        with self.assertRaises(Invalid):
            delivery.send(self.scope,{**self.mail,"subject":"Subject\r\nCc: hidden@example.test"})
        with store.db() as con:
            con.execute("UPDATE inventory SET qty=25 WHERE scope=? AND product='FLO-305PT'",(self.scope,))
        with self.assertRaises(Conflict):
            delivery.send(self.scope,self.mail)
        delivery.configure(self.scope,{"disconnect":True})
        with self.assertRaises(Conflict):
            delivery.send(self.scope,self.mail)
        self.client.send_message.assert_not_called()

    def test_mailbox_connection_is_private_and_never_sends_a_test_message(self):
        self.client.send_message.assert_not_called()
        self.assertNotIn(self.box["password"],repr(delivery.account(self.scope)))
        self.assertIsNone(delivery.account("another-workspace"))
        with self.app.test_request_context(base_url="http://elsewhere.example",environ_base={"REMOTE_ADDR":"192.0.2.3"}):
            with self.assertRaises(Forbidden): delivery.configure(self.scope,self.box)
