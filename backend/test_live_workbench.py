import base64
from contextlib import contextmanager
from email import policy
from email.message import EmailMessage
from io import BytesIO
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from werkzeug.exceptions import Conflict

import customer_delivery
import deepseek_client
import desk_records
import live_mail
import mail_intent
import prototype_store as store
import prototype_threads as threads
from server import app, init_db
import supplier_delivery


ADDRESS="operator@example.test"
SAMPLE="Please quote 8 FLO-305PT units and 24 MET-WT-2430 units."


def message(mid,body=SAMPLE,source="buyer@example.test",parent="",subject="Kitchen request"):
    mail=EmailMessage()
    mail["From"],mail["To"],mail["Subject"],mail["Message-ID"]=source,ADDRESS,subject,mid
    if parent:mail["In-Reply-To"]=parent
    mail.set_content(body)
    return mail.as_bytes(policy=policy.SMTP)


class Inbox:
    def __init__(self, raw):
        self.raw=raw
        self.epoch=b"100"
        self.search=[]
    def response(self,key):
        return key,[self.epoch if key=="UIDVALIDITY" else str(max(self.raw,default=0)+1).encode()]
    def uid(self,cmd,*args):
        if cmd=="SEARCH":
            self.search.append(args)
            return "OK",[b" ".join(str(k).encode() for k in self.raw)]
        uid,fields=int(args[0]),args[1]
        if "SIZE" in fields:return "OK",[f"1 (UID {uid} RFC822.SIZE {len(self.raw[uid])})".encode()]
        assert fields=="(BODY.PEEK[])"
        return "OK",[(b"1 FETCH",self.raw[uid]),b")"]
    def status(self,*args):
        return "OK",[f"INBOX (MESSAGES {len(self.raw)} UNSEEN 0)".encode()]


class Workbench(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        path=Path(self.tmp.name)
        self.addCleanup(patch.stopall)
        patch.dict(os.environ,{"QUOTE_PRIVATE_MODE":"1","QUOTE_OPERATOR_PASSWORD":"test-only-password",
            "QUOTE_IMAP_ADDRESS":ADDRESS,"QUOTE_PROTOTYPE_DB":str(path/"work.db"),"QUOTE_DEEPSEEK_API_KEY":"unit-test-only"}).start()
        patch.dict(app.config,{"DBPATH":str(path/"users.db"),"TESTING":True}).start()
        with app.app_context():init_db()
        self.scope=store.private_scope()
        self.headers={"Authorization":"Basic "+base64.b64encode(b"sales:test-only-password").decode(),
                      "X-Prototype-Token":self.scope}
        self.client=app.test_client()

    def extract(self):
        with store.db() as con:
            rows=con.execute("SELECT content FROM imap_mail WHERE scope=? AND state='queued'",(self.scope,)).fetchall()
        for row in rows:
            live_mail.extract_one(self.scope,ADDRESS,row)

    def test_zoho_uses_its_own_workspace_servers_and_credential(self):
        zoho = "sales@example.test"
        # A viewer cookie issued by the public demo must not open the Zoho inbox.
        self.client.post("/login", data={"account": "demo@rematlanta.com"})
        settings = {"QUOTE_MAIL_PROVIDER": "zoho-cn", "QUOTE_ZOHO_ADDRESS": zoho,
                    "QUOTE_IMAP_PASSWORD": "fixture-163", "QUOTE_ZOHO_APP_PASSWORD_FILE": "",
                    "QUOTE_ZOHO_APP_PASSWORD": ""}
        with patch.dict(os.environ, settings), patch.object(live_mail.imaplib, "IMAP4_SSL") as connect:
            scope = store.private_scope()
            self.assertNotEqual(scope, self.scope)
            self.assertEqual((zoho, zoho), (live_mail.account(), threads.workspace_mailbox()))
            self.assertIsNone(supplier_delivery.account(scope))
            self.assertFalse(live_mail.receive(scope))
            connect.assert_not_called()
            self.assertEqual(401, self.client.get("/api/ui-demo?action=mailbox-messages").status_code)
            self.assertEqual(200, self.client.get("/login").status_code)
            with patch.dict(os.environ, {"QUOTE_ZOHO_APP_PASSWORD": "fixture-zoho"}), patch.object(live_mail, "collect", return_value=False):
                inbox = connect.return_value.__enter__.return_value
                inbox.select.return_value = ("OK", [])
                live_mail.receive(scope)
                self.assertEqual(("imap.zoho.com.cn", 993), connect.call_args.args)
                inbox.login.assert_called_once_with(zoho, "fixture-zoho")
                inbox.select.assert_called_once_with("INBOX", readonly=True)
                sender = supplier_delivery.account(scope)
                self.assertEqual(("smtp.zoho.com.cn", 465, "tls", zoho, "fixture-zoho"),
                                 (sender.host, sender.port, sender.security, sender.address, sender.password))
                self.assertIsNone(supplier_delivery.account(self.scope))

    def original_order(self):
        box=Inbox({10:message("<buyer@example.test>")})
        live_mail.collect(self.scope,box)
        with patch("mail_intent.classify_deepseek",side_effect=AssertionError("No intent gate")):
            self.extract()
        data=store.workspace(self.scope)
        ident=data["imported"][0]["id"]
        project=store.create_project(self.scope,"Test kitchen")
        store.assign(self.scope,{"inquiry":ident,"project":project})
        return ident,project

    def test_metrics_include_recent_completions_of_older_emails(self):
        now=store.timestamp()
        old=now-40*86_400_000
        rows=[
            ("late first",old,"extracted",{"processed":now,"durationMs":0}),
            ("late reply",old,"reply",{"processed":now,"count":0}),
            ("just received",now,"queued",{}),
            ("out of period",old,"extracted",{"processed":old,"durationMs":4}),
        ]
        with store.db() as con:
            con.executemany("""INSERT INTO imap_mail(scope,account,mid,received,state,content,decision)
                VALUES(?,?,?,?,?,?,?)""",[(self.scope,ADDRESS,subject,received,state,store.dump({"subject":subject}),
                                             store.dump(decision)) for subject,received,state,decision in rows])
        res=self.client.get("/api/ui-demo?action=metrics",headers=self.headers)
        self.assertEqual(res.status_code,200)
        self.assertEqual({m["subject"]:m["processed"] for m in res.get_json()["inbound"]},
                         {"late first":now,"late reply":now,"just received":None})

    def test_inbox_review_survives_filing_at_the_options_step(self):
        live_mail.collect(self.scope, Inbox({10: message("<review-before-filing@example.test>")}))
        self.extract()
        item, = store.workspace(self.scope)["imported"]
        ident = item["id"]
        sku = "MET-WT-2430"

        def post(action, **payload):
            return self.client.post("/api/ui-demo?action=" + action, headers=self.headers, json={"inquiry": ident, **payload})

        self.assertEqual(post("correct-result", item=sku, language="en", tab=0,
                              changes={"qty": {"value": 5, "before": "24"}}).status_code, 200)
        self.assertEqual(post("recognized", count=2).status_code, 200)
        fields = [{"item": sku, "field": "qty", "proposed": 24, "confirmed": 5}]
        self.assertEqual(post("review-fields", fields=fields).get_json()["added"], 1)
        draft = {"buyer": "restaurant", "cart": [{"key": sku, "product": sku, "requested": sku, "qty": 5}]}
        self.assertEqual(post("desk-records", changes=[{"section": "orders", "key": ident, "after": draft}]).status_code, 200)
        before = store.workspace(self.scope)
        self.assertEqual((before["projects"], before["assignments"]), ([], {}))
        self.assertEqual(before["edits"][ident]["qty:" + sku], 5)
        with store.db() as con:
            self.assertFalse(store.reviewable_inquiry(con, "another-workspace", ident))

        project = store.create_project(self.scope, "Selected kitchen")
        stock = {"project": project, "rows": [{"product": sku, "qty": 5}]}
        self.assertEqual(post("check", **stock).status_code, 404)
        self.assertEqual(post("assign", project=project).get_json()["project"], project)
        self.assertEqual(post("assign", project=project).get_json()["project"], project)
        after = store.workspace(self.scope)
        self.assertEqual(after["assignments"], {ident: project})
        self.assertEqual(after["edits"][ident], before["edits"][ident])
        events = [e["action"] for e in after["history"][ident]]
        self.assertLess(events.index("reviewFields"), events.index("assign"))
        self.assertEqual(events.count("assign"), 1)
        with store.db() as con:
            self.assertEqual(desk_records.snapshot(con, self.scope)["records"]["orders"][ident], draft)
        self.assertEqual(post("review-fields", fields=fields).get_json()["added"], 0)
        self.assertEqual(store.begin_check(self.scope, {"inquiry": ident, **stock})["total"], 1)

    def test_demo_form_login_and_logout(self):
        target = "/concepts/?view=queue&screen=room"
        page = self.client.get(target, follow_redirects=True)
        self.assertIn(b"demo@rematlanta.com", page.data)
        self.assertNotIn(b'type="password"', page.data)
        self.assertNotIn(b"LX Group", page.data)
        guest = dict(account="demo@rematlanta.com", next=target)
        self.assertEqual(self.client.post("/login", data=guest).location, target)
        with patch("ui_demo.run_jobs"):
            snapshot = self.client.post("/api/ui-demo", json={}).get_json()
        self.assertTrue(snapshot["live"])
        headers = {"X-Prototype-Token": snapshot["token"]}
        self.assertEqual(self.client.get("/api/ui-demo?action=workspace", headers=headers).status_code, 200)
        for action in ("project", "desk-records", "send-supplier", "record-outgoing"):
            self.assertEqual(self.client.post("/api/ui-demo?action="+action, json={}, headers=headers).status_code, 403)
        self.client.post("/logout")
        form = dict(account="demo@rematlanta.com", password="wrong", next=target)
        self.assertEqual(self.client.post("/operator-login", data=form).status_code, 401)
        form["password"] = "test-only-password"
        response = self.client.post("/operator-login", data=form)
        self.assertEqual(response.location, target)
        for flag in ("Secure", "HttpOnly", "SameSite=Lax"):
            self.assertIn(flag, response.headers["Set-Cookie"])
        self.assertEqual(self.client.get("/api/ui-demo?catalog=1").status_code, 200)
        self.client.post("/logout")
        self.assertEqual(self.client.get("/api/ui-demo?catalog=1").status_code, 401)
        form["next"] = "//example.invalid"
        self.assertTrue(self.client.post("/operator-login", data=form).location.startswith("/concepts/"))

    def test_zoho_preview_is_english_and_scoped_to_sample_inquiries(self):
        with patch.dict(os.environ, {"QUOTE_MAIL_PROVIDER":"zoho-cn", "QUOTE_ZOHO_ADDRESS":ADDRESS}), patch("ui_demo.run_jobs"):
            for path in ("/", "/login?lang=zh-CN", "/operator-login?lang=zh-TW"):
                response = self.client.get(path, headers={"Accept-Language":"zh-CN,zh;q=0.9"},
                                           follow_redirects=True)
                self.assertEqual(response.headers["Referrer-Policy"], "same-origin")
                page = response.get_data(as_text=True)
                self.assertIn('<html lang="en"', page)
                self.assertNotIn('type="password"', page)
                self.assertNotRegex(page, r"[\u3400-\u9fff]")
            form = {"account":"demo@rematlanta.com"}
            for origin in ("null", "https://other.example"):
                self.assertEqual(403, self.client.post("/login", data=form, headers={"Origin":origin}).status_code)
            response = self.client.post("/login", data=form, base_url="https://localhost", headers={"Origin":"https://localhost"})
            self.assertEqual("/concepts/?view=queue&lang=en", response.location)
            sample = self.client.post("/api/ui-demo",json={}).get_json()
            self.assertFalse(sample.get("live"))
            self.assertNotIn("inbox", sample)
            self.assertNotEqual(self.scope, sample["token"])
            headers = {"X-Prototype-Token":sample["token"]}
            ws = self.client.get("/api/ui-demo?action=workspace",headers=headers).get_json()
            self.assertIn("Casa Norte", {p["name"] for p in ws["projects"]})
            self.assertEqual("", ws["supplierSender"])
            conversation = self.client.get("/api/ui-demo?action=conversation&inquiry=I-2401",headers=headers).get_json()
            self.assertEqual("sales@example.invalid", conversation["mailbox"])
            self.assertEqual(404,self.client.get("/api/ui-demo?action=workspace",
                                                  headers={"X-Prototype-Token":self.scope}).status_code)
            self.assertEqual(404,self.client.get("/api/ui-demo?token="+self.scope).status_code)
            self.assertEqual(403,self.client.get("/api/ui-demo?action=mailbox-messages",headers=headers).status_code)
            self.assertEqual(403,self.client.post("/api/ui-demo?action=send-supplier",headers=headers,json={}).status_code)

    def test_shared_demo_adds_mail_to_samples_once_and_refreshes_in_the_same_session(self):
        settings = {"QUOTE_MAIL_PROVIDER":"zoho-cn", "QUOTE_ZOHO_ADDRESS":ADDRESS,
                    "QUOTE_PUBLIC_DEMO_MAILBOX":ADDRESS}
        with patch.dict(os.environ, settings), patch("ui_demo.run_jobs"), patch.dict("ui_demo._sessions", clear=True):
            project = store.create_project(self.scope, "Existing customer")
            self.client.post("/login", data={"account":"demo@rematlanta.com"})
            session = self.client.post("/api/ui-demo", json={}).get_json()
            self.assertTrue(session["sharedDemo"])
            headers = {"X-Prototype-Token":session["token"]}
            def workspace():
                return self.client.get("/api/ui-demo?action=workspace", headers=headers).get_json()
            before = workspace()
            self.assertIn(project, {p["id"] for p in before["projects"]})
            self.assertIn("Casa Norte", {p["name"] for p in before["projects"]})
            self.assertEqual([], before["imported"])
            box = Inbox({10:message("<incremental@example.test>")})
            live_mail.collect(self.scope,box)
            queued, = workspace()["imported"]
            self.assertTrue(queued["awaitingExtraction"])
            self.extract()
            live_mail.collect(self.scope,box)
            after = workspace()
            mail, = after["imported"]
            self.assertEqual((queued["id"], "Kitchen request"), (mail["id"], mail["subject"]))
            self.assertEqual(before["projects"], after["projects"])
            refreshed = self.client.get("/api/ui-demo", query_string={"token":session["token"]}).get_json()
            self.assertEqual(1, refreshed["inbox"]["counts"]["extracted"])
            self.assertNotEqual(refreshed["mail"]["revision"],session["mail"]["revision"])
            conversation = self.client.get("/api/ui-demo",query_string={"action":"conversation","inquiry":mail["id"]},headers=headers).get_json()
            self.assertIn(SAMPLE, conversation["messages"][0]["body"])
            with patch("prototype_threads.quote_file", return_value=(b"pdf", "quote.pdf", "application/pdf")) as render:
                preview = {"inquiry":mail["id"], "preview":True}
                self.assertEqual(200,self.client.post("/api/ui-demo?action=quote-file", headers=headers,json=preview).status_code)
                render.assert_called_once_with(self.scope,preview)
            with patch.dict(os.environ, {"QUOTE_ZOHO_APP_PASSWORD_FILE":"", "QUOTE_ZOHO_APP_PASSWORD":""}):
                self.assertEqual(409,self.client.post("/api/ui-demo?action=send-supplier",headers=headers,json={}).status_code)
            self.assertEqual(404,self.client.get("/api/ui-demo?action=workspace",headers={"X-Prototype-Token":self.scope}).status_code)
            with patch.dict(os.environ, {"QUOTE_PUBLIC_DEMO_MAILBOX":"different@example.test"}):
                self.assertEqual(403,self.client.post("/api/ui-demo?action=send-supplier",headers=headers,json={}).status_code)
                self.assertNotIn("inbox", self.client.get("/api/ui-demo",query_string={"token":session["token"]}).get_json())
                self.assertEqual([],workspace()["imported"])

    def test_public_workspace_discards_old_approvals_and_rejects_stale_tabs(self):
        settings={"QUOTE_MAIL_PROVIDER":"zoho-cn","QUOTE_ZOHO_ADDRESS":ADDRESS,"QUOTE_PUBLIC_DEMO_MAILBOX":ADDRESS}
        with patch.dict(os.environ,settings),patch("ui_demo.run_jobs"),patch.dict("ui_demo._sessions",clear=True):
            self.client.post("/login",data={"account":"demo@rematlanta.com"})
            session=self.client.post("/api/ui-demo",json={}).get_json()
            self.assertTrue(session["live"] and session["sharedDemo"])
            self.assertEqual(200,self.client.get("/api/mail-pilot/examples").status_code)
            self.assertEqual(200,self.client.get("/api/session").status_code)
            public={"X-Prototype-Token":session["token"]}
            def post(action, data, headers=public):
                return self.client.post("/api/ui-demo?action="+action,json=data,headers=headers)
            def pending(headers):
                return self.client.get("/api/ui-demo?action=email-approvals",headers=headers).get_json()["items"]
            project=post("project",{"name":"Editable demo"}).get_json()["id"]
            self.assertIn(project,{p["id"] for p in store.workspace(self.scope)["projects"]})
            edit={"changes":[{"section":"quoteReplies","key":"Q-test","after":{"language":"en"}}]}
            self.assertEqual(200,post("desk-records",edit).status_code)
            employee=self.client.get("/api/ui-demo?action=desk-records",headers=self.headers).get_json()
            self.assertEqual("en",employee["records"]["quoteReplies"]["Q-test"]["language"])
            with store.db() as con:
                con.execute("""CREATE TABLE email_approvals(scope TEXT,id TEXT,revision TEXT,created INTEGER,
                    lease INTEGER,payload TEXT,PRIMARY KEY(scope,id))""")
                for kind in ("question","quote","supplier"):
                    payload=store.dump({"draft":{"inquiry":"I-2401"},"preview":{"subject":kind}})
                    con.execute("INSERT INTO email_approvals VALUES(?,?, 'v1',1,0,?)",(self.scope,kind,payload))
                con.execute("INSERT INTO email_approvals VALUES('other-scope','question','v1',1,0,?)",(payload,))
                con.execute("INSERT INTO email_approvals VALUES(?, 'sending','v1',1,?,?)",
                            (self.scope, store.timestamp()+180000, payload))
            with patch("customer_delivery.send") as customer, patch("supplier_delivery.send") as supplier:
                for _ in range(2):
                    store._ready.discard(os.environ["QUOTE_PROTOTYPE_DB"])
                    with store.db() as con:
                        self.assertEqual(3,con.execute("SELECT count(*) FROM events WHERE scope=? AND label='emailDraftDiscarded'",
                                                      (self.scope,)).fetchone()[0])
                        self.assertEqual({(self.scope,"sending"),("other-scope","question")},
                                         {tuple(r) for r in con.execute("SELECT scope,id FROM email_approvals")})
                for headers in (public,self.headers):
                    self.assertEqual([],pending(headers))
                    for action in ("submit-email","approve-email","discard-email"):
                        self.assertEqual(410,post(action,{"id":"quote","revision":"v1"},headers).status_code)
                customer.assert_not_called()
                supplier.assert_not_called()
                with store.db() as con:
                    self.assertEqual("en",desk_records.snapshot(con,self.scope)["records"]["quoteReplies"]["Q-test"]["language"])

    def test_demo_account_sends_customer_questions_supplier_inquiries_and_quote_pdfs_directly(self):
        from contextlib import nullcontext
        from unittest.mock import Mock
        settings={"QUOTE_MAIL_PROVIDER":"zoho-cn","QUOTE_ZOHO_ADDRESS":ADDRESS,"QUOTE_PUBLIC_DEMO_MAILBOX":ADDRESS,
                  "QUOTE_ZOHO_APP_PASSWORD_FILE":"","QUOTE_ZOHO_APP_PASSWORD":"test-smtp"}
        smtp=Mock()
        with patch.dict(os.environ,settings), patch("ui_demo.run_jobs"), patch.dict("ui_demo._sessions",clear=True), \
             patch.object(supplier_delivery,"connection",return_value=nullcontext(smtp)):
            self.client.post("/login",data={"account":"demo@rematlanta.com"})
            session=self.client.post("/api/ui-demo",json={}).get_json()
            public={"X-Prototype-Token":session["token"]}
            ident,project=self.original_order()
            sku="FLO-305PT"
            supplier=store.assign_manufacturer(self.scope,{"name":"Test factory","products":{sku:""}})["id"]
            job=store.begin_check(self.scope,{"project":project,"inquiry":ident,"rows":[{"product":sku,"qty":8}]})
            store.advance_checks()
            rows=store.workspace(self.scope)["stock"]
            gap=rows[sku]["qty"]
            quote={"id":"Q-draft-test","discount":0}
            desk_records.save(self.scope,{"changes":[{"section":"quotes","key":quote["id"],"after":quote}]})
            drafts=[("question","ask-customer",{"to":"buyer@example.test","requestId":"ask-direct-451"}),
                    ("supplier","send-supplier",{"to":"factory@example.test","subject":"Stock","manufacturer":supplier,
                                 "lines":[{"product":sku,"onHand":gap,"needed":8}]}),
                    ("quote","record-outgoing",{"to":"buyer@example.test","quote":quote})]
            for index,(kind,action,fields) in enumerate(drafts):
                data=dict(inquiry=ident,project=project,job=job["id"],body="Direct delivery",**fields)
                response=self.client.post("/api/ui-demo?action="+action,json=data,headers=public)
                self.assertEqual(response.status_code,200,response.get_data(as_text=True))
                sent=smtp.send_message.call_args.args[0]
                self.assertEqual((ADDRESS,fields["to"]),(str(sent["From"]),str(sent["To"])))
                if kind=="quote":
                    self.assertTrue(next(sent.iter_attachments()).get_payload(decode=True).startswith(b"%PDF"))
                retry=self.client.post("/api/ui-demo?action="+action,json=data,headers=public)
                self.assertIn(retry.status_code,(200,409))
                self.assertEqual(index+1,smtp.send_message.call_count)
                self.assertEqual([],self.client.get("/api/ui-demo?action=email-approvals",headers=public).get_json()["items"])
            thread=self.client.get("/api/ui-demo",query_string={"action":"conversation","inquiry":ident},headers=public).get_json()
            self.assertEqual({"question","quote"},{m["kind"] for m in thread["messages"] if m["method"]=="SMTP"})
            with patch.object(supplier_delivery,"DEMO_SENDS_PER_HOUR",3):
                extra={"inquiry":ident,"requestId":"ask-direct-452","to":"buyer@example.test","body":"A follow-up"}
                limited=self.client.post("/api/ui-demo?action=ask-customer",json=extra,headers=public)
                self.assertEqual(429,limited.status_code)
                self.assertEqual(3,smtp.send_message.call_count)

    def test_private_sign_in_ticket_is_single_use_and_expires(self):
        runner = app.test_cli_runner()
        with patch.dict(os.environ, {"QUOTE_MAIL_PROVIDER":"zoho-cn", "QUOTE_ZOHO_ADDRESS":ADDRESS}):
            issued = runner.invoke(args=["workspace_login","ticket"])
            self.assertEqual(issued.exit_code, 0, issued.output)
            form = {"account":"demo@rematlanta.com", "ticket":issued.output.strip()}
            self.assertEqual(self.client.post("/operator-login",data=form).location, "/concepts/?view=queue&lang=en")
            with patch("ui_demo.run_jobs"):
                self.assertEqual(self.scope,self.client.post("/api/ui-demo",json={}).get_json()["token"])
            self.client.post("/logout")
            self.assertEqual(401,self.client.post("/operator-login",data=form).status_code)
            with patch("workspace_login.time.time",return_value=1):
                expired = runner.invoke(args=["workspace_login","ticket"]).output.strip()
            self.assertEqual(401,self.client.post("/operator-login",data={**form,"ticket":expired}).status_code)

    def test_private_workspace_requires_login_and_has_no_demo_mail(self):
        self.assertEqual(302,self.client.get("/concepts/").status_code)
        self.assertEqual(401,self.client.post("/api/ui-demo",json={}).status_code)
        self.assertEqual(200,self.client.get("/healthz").status_code)
        with patch("ui_demo.run_jobs"):
            data=self.client.post("/api/ui-demo",json={},headers=self.headers).get_json()
        self.assertEqual((True,self.scope,{}),(data["live"],data["token"],data["events"]))
        self.assertEqual(ADDRESS,data["inbox"]["address"])
        self.assertEqual([],store.workspace(self.scope)["projects"])
        self.assertEqual([],store.workspace(self.scope)["imported"])
        self.assertEqual(404,self.client.get("/api/ui-demo?action=conversation&inquiry=I-2401",headers=self.headers).status_code)
        with patch.dict(os.environ,{"QUOTE_IMAP_ADDRESS":"another@example.test"}):
            self.assertNotEqual(self.scope,store.private_scope())
            self.assertEqual(404,self.client.get("/api/ui-demo?action=workspace",headers=self.headers).status_code)

    def test_incremental_sync_routes_and_deduplicates_across_uidvalidity(self):
        ident,project=self.original_order()
        box=Inbox({10:message("<buyer@example.test>"),11:message("<reply@example.test>","Thanks",parent="<buyer@example.test>")})
        live_mail.collect(self.scope,box)
        self.assertEqual(("UID","11:*"),box.search[-1][1:])
        with patch("mail_intent.classify_deepseek",side_effect=AssertionError("No intent gate")):self.extract()
        self.assertEqual(2,len(threads.conversation(self.scope,ident)["messages"]))
        box.epoch=b"101"
        live_mail.collect(self.scope,box)
        self.extract()
        self.assertEqual({"reply":1,"extracted":1},live_mail.status(self.scope)["counts"])
        state = live_mail.status(self.scope)
        self.assertEqual(2, state["total"])
        self.assertEqual(10, state["intervalSeconds"])
        self.assertEqual(2,len(live_mail.messages(self.scope,None)["messages"]))
        self.assertEqual(project,store.workspace(self.scope)["assignments"][ident])

    def test_163_without_uidnext_keeps_old_mail_out_and_picks_up_the_next_delivery(self):
        class NetEase(Inbox):
            def response(self, key):
                if key == "UIDNEXT": return key, [None]
                if key == "EXISTS": return key, [str(len(self.raw)).encode()]
                return super().response(key)

            def uid(self, cmd, *args):
                if cmd == "FETCH" and args == ("*", "(UID)"):
                    return "OK", [f"1 (UID {max(self.raw)})".encode()]
                if cmd == "SEARCH" and "SINCE" in args: return "OK", [b""]
                return super().uid(cmd, *args)

        box = NetEase({100: message("<old@example.test>")})
        live_mail.collect(self.scope, box)
        self.assertEqual([], live_mail.messages(self.scope, None)["messages"])
        box.raw[101] = message("<new@example.test>")
        live_mail.collect(self.scope, box)
        self.assertEqual(("UID","101:*"), box.search[-1][1:])
        self.assertEqual(1,len(live_mail.messages(self.scope, None)["messages"]))

    def test_every_new_email_is_extracted_before_opening_even_with_no_products(self):
        attachment = EmailMessage()
        attachment["From"],attachment["To"],attachment["Message-ID"] = "buyer@example.test",ADDRESS,"<list@example.test>"
        attachment["Subject"] = "FYI"
        attachment.set_content("Please see attached.")
        attachment.add_attachment("数量,型号,描述\n7,FLO-305PT,设备\n".encode(),maintype="text",subtype="csv",filename="items.csv")
        box=Inbox({10:attachment.as_bytes(policy=policy.SMTP),11:message("<hello@example.test>","Thanks!","buyer@example.test",subject="Hello")})
        arrivals=[]
        with patch.object(mail_intent,"classify_deepseek",side_effect=AssertionError("Intent must be skipped")), \
             patch.object(deepseek_client,"json_chat",side_effect=AssertionError("Structured rows need no cloud call")):
            live_mail.collect(self.scope,box,lambda:arrivals.append(1))
            live_mail.extract_pending(self.scope)
            live_mail.extract_pending(self.scope)
        self.assertEqual(len(arrivals),2)
        workspace=store.workspace(self.scope)
        self.assertFalse(workspace["projects"])
        by_subject={item["subject"]:item for item in workspace["imported"]}
        item=by_subject["FYI"]
        field,=item["docs"][1]["extracted"]
        self.assertEqual((field["key"],field["qty"],field["at"]["anchor"],field["qtyAt"]["anchor"]),("FLO-305PT",7,"B2","A2"))
        self.assertEqual((by_subject["Hello"]["recognition"]["count"],item["recognition"]["count"]),(0,1))
        self.assertEqual([e["action"] for e in workspace["history"][item["id"]]],["receive","aiExtract"])
        stats=self.client.get("/api/ui-demo?action=metrics",headers=self.headers).get_json()["inbound"]
        self.assertEqual(len(stats),2)
        for row in stats:
            self.assertEqual((row["state"],row["modelMs"]),("extracted",0))
            self.assertGreaterEqual(row["durationMs"],0)
            self.assertLessEqual(row["queuedAt"],row["started"])
            self.assertLessEqual(row["started"],row["processed"])

    def test_prose_goes_directly_to_extraction_and_failed_mail_does_not_block_following_mail(self):
        prose="Send five Blue Finch units when convenient."
        box=Inbox({10:message("<prose@example.test>",prose),11:message("<known@example.test>")})
        live_mail.collect(self.scope,box)
        with patch.object(deepseek_client,"json_chat",side_effect=deepseek_client.ModelError("temporary")):
            live_mail.extract_pending(self.scope)
        self.assertEqual(live_mail.status(self.scope)["counts"],{"queued":1,"extracted":1})
        with store.db() as con:
            con.execute("UPDATE imap_mail SET decision=json_set(decision,'$.retryAfter',0) WHERE scope=? AND state='queued'",(self.scope,))
        response={"items":[{"line":0,"label":"Blue Finch","quantity":5,"quantityText":"five"},
                           {"line":0,"label":"Unknown invented model","quantity":10}]}
        with patch.object(deepseek_client,"json_chat",return_value=response) as rpc:
            live_mail.extract_pending(self.scope)
        self.assertEqual(rpc.call_count,1)
        item=next(q for q in store.workspace(self.scope)["imported"] if q["docs"][0]["text"].strip()==prose)
        row,=item["docs"][0]["extracted"]
        self.assertEqual((row["label"],row["qty"],row["at"]["anchor"]),("Blue Finch",5,"p0"))

    def test_incoming_sentence_retains_three_independently_counted_products_without_models(self):
        body = "Quote 20 commercial chairs, 5 tables and 2 refrigerated prep tables"
        box = Inbox({10: message("<compound@example.test>", body)})
        expected = [("commercial chairs", 20), ("tables", 5), ("refrigerated prep tables", 2)]
        response = {"items": [dict(line=0,label=name,itemText=f"{n} {name}",quantity=n,quantityText=str(n)) for name,n in expected]}
        response["items"][0]["recommendedFamily"] = "Not in the catalog"
        response["items"][1]["recommendedFamily"] = "Work Table, Heavy-duty"
        with patch.object(deepseek_client, "json_chat", return_value=response) as model:
            live_mail.collect(self.scope, box)
            live_mail.extract_pending(self.scope)
        self.assertEqual(model.call_count, 1)
        self.assertEqual(model.call_args.args[1]["lines"], [{"line":0,"text":body}])
        self.assertIn("Glass Rack Station", model.call_args.args[1]["catalogFamilies"])
        inquiry, = store.workspace(self.scope)["imported"]
        document, = inquiry["docs"]
        self.assertEqual(inquiry["recognition"]["count"], 3)
        self.assertEqual([(e["label"], e["qty"]) for e in document["extracted"]], expected)
        self.assertIsNone(document["extracted"][0]["recommendedFamily"])
        self.assertEqual(document["extracted"][1]["recommendedFamily"], "Work Table, Heavy-duty")
        for e in document["extracted"]:
            start, end = e["qtyAt"]["range"]
            self.assertEqual(body[start:end], str(e["qty"]))

    def test_manual_import_uses_the_model_and_keeps_project_creation_atomic_on_retry(self):
        body = "For chairs we need two dozen, while for tables a pair would do."
        args = dict(newProject="Dining room",notes=[dict(name="Description",text=body)])
        endpoint = "/api/ui-demo?action=import"
        with patch.object(deepseek_client, "json_chat", side_effect=deepseek_client.ModelError("temporary")):
            self.assertEqual(self.client.post(endpoint,json=args,headers=self.headers).status_code, 503)
        self.assertEqual(store.workspace(self.scope)["projects"], [])
        response = {"items":[dict(line=0,itemText="chairs we need two dozen",label="chairs",quantity=24,quantityText="two dozen"),
                             dict(line=0,itemText="tables a pair",label="tables",quantity=2,quantityText="a pair")]}
        with patch.object(deepseek_client, "json_chat", return_value=response) as model:
            saved = self.client.post(endpoint,json=args,headers=self.headers)
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(model.call_args.args[1]["lines"], [{"line":0,"text":body}])
        inquiry, = store.workspace(self.scope)["imported"]
        self.assertEqual(inquiry["subject"], "Quotation")
        self.assertEqual(inquiry["docs"][0]["text"], body)
        self.assertEqual(saved.get_json()["project"], inquiry["projectId"])
        self.assertIn("deepseek",inquiry["recognition"]["engine"])
        fields = inquiry["docs"][0]["extracted"]
        self.assertEqual([(e["label"],e["qty"]) for e in fields], [("chairs",24),("tables",2)])

    def test_deepseek_uses_release_alias_and_requires_original_evidence(self):
        fake={"kind":"inquiry","why":"ask","source":"body","evidence":"old request","english":"Old request"}
        response={"choices":[{"finish_reason":"stop","message":{"content":json.dumps(fake)}}]}
        with patch("deepseek_client.request.urlopen",return_value=BytesIO(json.dumps(response).encode())) as rpc:
            result=mail_intent.classify_deepseek("Kitchen order",SAMPLE+"\n> old request")
        self.assertEqual("review",result["kind"])
        req=rpc.call_args.args[0]
        data=json.loads(req.data)
        self.assertEqual(("https://api.deepseek.com/chat/completions","deepseek-flash"),(req.full_url,data["model"]))
        self.assertNotIn("old request",data["messages"][1]["content"])

    def test_server_records_merge_nonoverlapping_changes_and_reject_stale_updates(self):
        def write(key,quantity,previous=None):
            return desk_records.save(self.scope,{"changes":[{"section":"orders","key":key,"before":previous,"after":quantity}]})
        write("order-a",2)
        write("order-b",5)
        write("order-a",3,2)
        with self.assertRaises(Conflict):write("order-a",8,2)
        with store.db() as con:self.assertEqual({"order-a":3,"order-b":5},desk_records.snapshot(con,self.scope)["records"]["orders"])

    def test_private_workspace_uses_its_preset_sender_for_supplier_and_customer_email(self):
        from contextlib import nullcontext
        from unittest.mock import Mock
        ident,project=self.original_order()
        sku="FLO-305PT"
        owner=store.assign_manufacturer(self.scope,{"name":"Test supplier","products":{sku:""}})
        job=store.begin_check(self.scope,{"project":project,"inquiry":ident,"rows":[{"product":sku,"qty":8}]})
        store.advance_checks()
        supplier={"project":project,"inquiry":ident,"job":job["id"],"manufacturer":owner["id"],
                  "lines":[{"product":sku,"onHand":5,"needed":8}],"to":"factory@example.test","subject":"Stock","body":"Please confirm stock."}
        question={"inquiry":ident,"requestId":"ask-preset-1","to":"buyer@example.test","body":"Please confirm quantity."}
        def post(action,data):
            return self.client.post("/api/ui-demo?action="+action,json=data,headers=self.headers)
        def workspace():
            return self.client.get("/api/ui-demo?action=workspace",headers=self.headers).get_json()
        secret_file=Path(self.tmp.name)/"smtp-code"
        secret_file.write_text("fixture-authorization-code",encoding="utf-8")
        stale=supplier_delivery.Mailbox("old@example.test","smtp.example.test",465,"tls","old","obsolete")
        smtp=Mock()
        with patch.dict(supplier_delivery._accounts,{self.scope:stale}), \
             patch.dict(os.environ,{"QUOTE_IMAP_PASSWORD_FILE":str(secret_file),"QUOTE_IMAP_PASSWORD":""}), \
             patch.object(supplier_delivery,"connection",return_value=nullcontext(smtp)) as connect:
            state=workspace()
            self.assertEqual(ADDRESS,state["supplierSender"])
            self.assertNotIn("fixture-authorization-code",str(state))
            self.assertIsNone(supplier_delivery.account("another-workspace"))
            self.assertEqual(409,post("supplier-mailbox",{"disconnect":True}).status_code)
            self.assertEqual(409,post("supplier-mailbox",{"address":"another@example.test"}).status_code)
            self.assertEqual(409,post("send-supplier",{**supplier,"from":"wrong@example.test"}).status_code)
            self.assertEqual(409,post("ask-customer",{**question,"from":"wrong@example.test"}).status_code)
            connect.assert_not_called()
            receipt=post("send-supplier",supplier)
            self.assertEqual(200,receipt.status_code,receipt.get_json())
            reply=post("ask-customer",question)
            self.assertEqual(200,reply.status_code,reply.get_json())
            self.assertEqual([(ADDRESS,"factory@example.test"),(ADDRESS,"buyer@example.test")],
                [(str(call.args[0]["From"]),str(call.args[0]["To"])) for call in smtp.send_message.call_args_list])
            for call in connect.call_args_list:
                box=call.args[0]
                self.assertEqual((ADDRESS,"smtp.163.com",465,"tls",ADDRESS,"fixture-authorization-code"),
                                 (box.address,box.host,box.port,box.security,box.username,box.password))
            secret_file.unlink()
            self.assertEqual("",workspace()["supplierSender"])
            self.assertEqual(409,post("ask-customer",question).status_code)
            self.assertEqual(2,smtp.send_message.call_count)

    def test_quote_delivery_freezes_attachment_and_does_not_send_twice(self):
        ident,project=self.original_order()
        job=store.begin_check(self.scope,{"project":project,"inquiry":ident,"rows":[{"product":"FLO-305PT","qty":8}]})
        store.advance_checks()
        payload={"inquiry":ident,"quote":{"id":"Q-LIVE-001","discount":0},"body":"Quotation attached.","job":job["id"],"to":"buyer@example.test"}
        sent=[]
        class Transport:
            def send_message(self,msg):sent.append(msg)
        @contextmanager
        def deliver(_box):yield Transport()
        with patch.dict(os.environ,{"QUOTE_IMAP_PASSWORD_FILE":"","QUOTE_IMAP_PASSWORD":"test-only"}),patch.object(supplier_delivery,"connection",deliver):
            with self.assertRaises(Conflict):
                customer_delivery.send(self.scope,{**payload,"from":"different@example.test"},"quote")
            one=customer_delivery.send(self.scope,payload,"quote")
            two=customer_delivery.send(self.scope,payload,"quote")
        self.assertEqual(one["mid"],two["mid"])
        self.assertEqual(1,len(sent))
        self.assertEqual(ADDRESS,sent[0]["From"])
        self.assertEqual("buyer@example.test",str(sent[0]["To"]))
        self.assertEqual(payload["body"],sent[0].get_body().get_content().strip())
        pdf=next(sent[0].iter_attachments()).get_payload(decode=True)
        self.assertTrue(pdf.startswith(b"%PDF"))
        self.assertEqual(pdf,threads.quote_file(self.scope,{"inquiry":ident,"quote":{"id":"Q-LIVE-001"},"sent":True})[0])
        row=one["snapshot"]["rows"][0]
        self.assertEqual(("FLO-305PT",store.BY_ID["FLO-305PT"]["name"],store.BY_ID["FLO-305PT"]["detail"]),
                         (row["modelId"],row["name"],row["description"]))
        self.assertEqual("<buyer@example.test>",sent[0]["In-Reply-To"])

    def test_shortages_use_verified_rows_and_replies_match_recipient(self):
        ident,project=self.original_order()
        sku1,sku2="FLO-305PT","MET-WT-2430"
        manufacturer=store.assign_manufacturer(self.scope,{"name":"Manufacturer","products":{sku1:"",sku2:""}})["id"]
        job=store.begin_check(self.scope,{"project":project,"inquiry":ident,"rows":[{"product":sku1,"qty":8},{"product":sku2,"qty":24}]})
        store.advance_checks();store.advance_checks()
        lines=[{"product":sku1,"needed":8,"onHand":5},{"product":sku2,"needed":24,"onHand":20}]
        payload={"project":project,"inquiry":ident,"job":job["id"],"manufacturer":manufacturer,"lines":lines,"language":"en"}
        with patch.object(deepseek_client,"json_chat",return_value={"opening":"Please confirm stock.","closing":"Thanks."}):
            draft=supplier_delivery.draft(self.scope,payload)
        items=[f"{store.BY_ID[sku]['name']} · {store.BY_ID[sku]['detail']} × {qty}" for sku,qty in [(sku1,3),(sku2,4)]]
        self.assertTrue(draft["subject"].startswith("Stock inquiry · Handle Waste Valve"))
        self.assertTrue(draft["subject"].endswith("+1 more"))
        self.assertLessEqual(len(draft["subject"]),60)
        self.assertEqual("Please confirm stock.\n\n"+"\n".join(items)+"\n\nThanks.",draft["body"])
        self.assertNotIn("to",draft)
        mid="<supplier-out@example.test>"
        mail={**draft,"project":project,"inquiry":ident,"messageId":mid,"to":"factory@example.test","lines":lines,"replies":[]}
        with store.db() as con:
            con.execute("INSERT INTO supplier_deliveries VALUES(?,?,?,?,?,?,?,?,?)",
                        (self.scope,mid,1,manufacturer,project,ident,store.timestamp(),"sent",store.dump(mail)))
        live_mail.collect(self.scope,Inbox({12:message("<supplier-reply@example.test>",sku1+" available 3","factory@example.test",mid)}))
        with patch("mail_extraction.extract",side_effect=AssertionError("Supplier mail must bypass inquiry extraction")):
            self.extract()
        delivery=store.workspace(self.scope)["supplierDeliveries"][mid]
        self.assertEqual(1,len(delivery["replies"]))
        self.assertEqual("factory@example.test",delivery["replies"][0]["sender"])


if __name__=="__main__":unittest.main()
