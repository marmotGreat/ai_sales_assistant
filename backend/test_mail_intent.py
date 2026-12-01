from io import BytesIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import mail_intent as mail
from server import app


class MailPreviewTest(unittest.TestCase):
    def test_published_cases_include_original_evidence(self):
        expected = {"ask": "inquiry", "change": "revision", "ack": "other",
                    "offer": "other", "attachment": "review", "header": "inquiry",
                    "spanish": "inquiry", "stock": "review"}
        for case in mail.public_examples():
            with self.subTest(case=case["id"]):
                result = case["result"]
                self.assertEqual(result["kind"], expected[case["id"]])
                self.assertIn(result["evidence"], case[result["source"]])

    def test_greeting_quote_history_and_direction(self):
        cases = [
            ("RFQ", "Dear Sales, could you quote 12 units?", "inquiry"),
            ("询价", "请查收我司给贵司的报价。", "other"),
            ("Re: 请报 6 台洗碗机的价格", "谢谢。\n> 请报价 6 台洗碗机。", "other"),
            ("Re: RFQ", "Thank you.\nOn Monday, A wrote:\nPlease quote 12 units.", "other"),
            ("询价", "我们想向您咨询明天能发货吗？", "review"),
            ("报价", "请不要报价。", "other"),
            ("催货", "已付款，请发货。另外请报 2 台洗碗机的价格。", "inquiry"),
            ("For a new store", "¿Podrían enviarnos una cotización?", "inquiry"),
            ("工作枱", "您好，請報價 3 台工作枱。", "inquiry"),
        ]
        for subject, body, expected in cases:
            with self.subTest(body=body):
                self.assertEqual(mail.preview({"subject": subject, "body": body})["kind"], expected)

    def test_company_gpt_returns_verifiable_words_and_does_not_use_quoted_history(self):
        def model(quote):
            result = {"kind":"inquiry","why":"ask","source":"body","evidence":quote,"english":quote}
            return BytesIO(json.dumps({"status":"completed","output":[{"type":"message","content":[
                {"type":"output_text","text":json.dumps(result)}]}]}).encode())

        with patch.dict("os.environ", {"QUOTE_GPT_API_KEY":"for-local-mock","QUOTE_GPT_MODEL":"test-model"}):
            for quote, expected in [("Please quote 9 tables.", "inquiry"), ("old inquiry", "review")]:
                with patch("deepseek_client.request.urlopen",return_value=model(quote)) as rpc:
                    result = mail.preview({"subject":"Kitchen","body":"Please quote 9 tables.\n> old inquiry","engine":"gpt"})
                    self.assertEqual(result["kind"], expected)
                    self.assertEqual(result["engine"], "gpt")
                    payload = json.loads(rpc.call_args.args[0].data)
                    self.assertNotIn("old inquiry", payload["input"])
                    self.assertIs(payload["store"], False)

    def test_public_examples_and_private_preview(self):
        with app.test_client() as client:
            self.assertEqual(client.get("/api/mail-pilot/examples").status_code, 200)
            self.assertEqual(client.post("/api/mail-pilot/preview",json={"subject":"RFQ"}).status_code, 401)

    def test_workspace_json_mode_uses_gateway_and_mentions_json_in_the_input(self):
        from deepseek_client import json_chat
        output = {"status":"completed","output":[{"type":"message","content":[
            {"type":"output_text","text":'{"items":[]}'}]}]}
        with TemporaryDirectory() as directory:
            key = Path(directory)/"gateway_key"
            key.write_text("unit-test-value", encoding="utf-8")
            settings = {"QUOTE_AI_PROVIDER":"gpt","QUOTE_GPT_MODEL":"test-workspace-model",
                        "QUOTE_GPT_BASE_URL":"https://gateway.example.test/v1/",
                        "QUOTE_GPT_API_KEY_FILE":str(key)}
            with patch.dict("os.environ", settings), patch("deepseek_client.request.urlopen",
                    return_value=BytesIO(json.dumps(output).encode())) as rpc:
                self.assertEqual({"items":[]}, json_chat("Extract items.", {"lines":["two tables"]}))
                req = rpc.call_args.args[0]
                self.assertEqual("https://gateway.example.test/v1/responses", req.full_url)
                self.assertEqual("Bearer unit-test-value", req.get_header("Authorization"))
                payload = json.loads(req.data)
                self.assertEqual("test-workspace-model", payload["model"])
                self.assertIn("json", payload["input"].lower())
                self.assertEqual({"type":"json_object"}, payload["text"]["format"])


if __name__ == "__main__":
    unittest.main()
