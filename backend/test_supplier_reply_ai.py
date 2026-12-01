import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import live_mail
import supplier_reply_ai as ai
from test_live_workbench import Inbox, ADDRESS, message


class SupplierReplyTest(unittest.TestCase):
    def test_received_mail_is_matched_parsed_persisted_and_processed_once(self):
        sku, mid = "MET-UBBS-1824", "<blender@example.test>"
        body = 'Blender Station · D24-3/8” W18” H33”, 10” x 12” x 6”, Item #28. Available on Dec 7, estimated stock: 400 units.'
        result = {"rows": [{"product": sku, "evidence": body, "available": 400, "availableOn": "Dec 7",
                            "ship": "Dec 8", "eta": ""}]}
        thread = {"lines": [{"product": sku, "needed": 90, "onHand": 0}], "to": "factory@example.test",
                  "inquiry": "order", "replies": []}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
                "QUOTE_PROTOTYPE_DB": str(Path(tmp)/"test.db"), "QUOTE_IMAP_ADDRESS": ADDRESS}), \
                patch.object(live_mail, "account", return_value=ADDRESS), \
                patch.object(ai.deepseek_client, "configured", return_value=True), \
                patch.object(ai.deepseek_client, "json_chat", return_value=result) as model:
            with ai.store.db() as con:
                con.execute("INSERT INTO supplier_deliveries VALUES(?,?,?,?,?,?,?,?,?)",
                            ("s", mid, 0, "factory", "project", "order", 0, "sent", json.dumps(thread)))
            live_mail.collect("s", Inbox({1: message("<reply@example.test>", body+"\n> original: 90 units", thread["to"], mid)}))
            for _ in range(2):
                live_mail.extract_pending("s")
            model.assert_called_once()
            self.assertNotIn("original", model.call_args.args[1]["reply"])
            reply, = ai.store.workspace("s")["supplierDeliveries"][mid]["replies"]
            a = reply["answers"][sku]
            self.assertEqual((reply["answerEngine"], a["available"], a["availableOn"], a["ship"], a["eta"]),
                             ("deepseek", 400, "Dec 7", "", ""))
