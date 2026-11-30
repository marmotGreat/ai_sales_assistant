import tempfile
import unittest
from pathlib import Path

from business import BY_ID, BY_SKU, Invalid, calculate, empty_draft, parse_request, validate_draft
from server import app, init_db


class PriceBookTest(unittest.TestCase):
    def test_two_units_at_five_percent_with_separate_freight(self):
        draft = empty_draft()
        draft.update(cart=[{"product": "MET-WTH-2430", "qty": 2}], discount=5)
        quote = calculate(draft, {})
        self.assertEqual(BY_ID["MET-WTH-2430"]["priceCents"], 54400)
        self.assertEqual(quote["totalCents"], 103360)
        self.assertEqual(quote["mockFreightCents"], 5000)
        self.assertFalse(quote["freightIncluded"])
        self.assertEqual(quote["lines"][0]["stockStatus"], "unknown")

    def test_multiple_price_book_variants_require_selection(self):
        parsed = parse_request("LIT-AEHP36-ISDD, 2")
        self.assertEqual(parsed["lines"], [])
        self.assertEqual(len(parsed["choices"][0]["candidates"]), 2)
        self.assertEqual(len(BY_SKU["FLO-122"]), 2)

    def test_template_matches_dimensions_and_is_optional_for_old_drafts(self):
        draft = empty_draft()
        self.assertNotIn("template", validate_draft(draft)["room"])
        for invalid_template in ("cafe", "unknown"):
            with self.subTest(template=invalid_template), self.assertRaises(Invalid):
                draft["room"]["template"] = invalid_template
                validate_draft(draft)

    def test_invalid_quantities_and_unknowns_are_visible(self):
        parsed = parse_request(
            "MET-WTH-2430 x 2\nMET-WTH-2430, 3\nUNKNOWN-SKU\nMET-WTH-2430, -2\nMET-WTH-2430, 10000"
        )
        self.assertEqual(parsed["lines"][0]["qty"], 5)
        self.assertEqual(len(parsed["missed"]), 3)

    def test_entrance_at_a_wall_end_survives_saving_and_reloading(self):
        draft = empty_draft()
        draft["room"].update(width=1392, depth=120)
        for side in ("top", "bottom"):
            for position in (18 / 1392, 1 - 18 / 1392):
                with self.subTest(side=side, position=position):
                    draft["room"].update(door=side, position=position)
                    saved = validate_draft(draft)
                    self.assertEqual(validate_draft(saved), saved)
        draft["room"].update(door="left", position=0.05)
        self.assertEqual(validate_draft(draft)["room"]["position"], 0.05)
        draft["room"]["position"] = 0
        with self.assertRaises(Invalid):
            validate_draft(draft)


class AccountBoundaryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.original_path = app.config["DBPATH"]
        app.config["DBPATH"] = str(Path(self.tmp.name) / "test.sqlite3")
        init_db()
        self.a, self.b = app.test_client(), app.test_client()
        for client, name in [(self.a, "同事甲"), (self.b, "同事乙")]:
            self.assertEqual(
                client.post(
                    "/api/register", json={"name": name, "password": "only-for-tests"}
                ).status_code,
                200,
            )

    def tearDown(self):
        app.config["DBPATH"] = self.original_path
        self.tmp.cleanup()

    def test_seating_template_survives_saving_and_only_catalog_devices_are_quoted(self):
        draft = empty_draft()
        draft["mode"] = "plan"
        draft["room"].update(template="cafe", width=240, depth=360)
        draft["room"]["furniture"] = [{"key":"dining-1","product":"table-four","x":48,"y":96,"rotation":90}]
        self.assertEqual(self.a.put("/api/draft", json={"version": 0, "draft": draft}).status_code, 200)
        self.assertEqual(self.a.get("/api/draft").json["draft"]["room"], draft["room"])
        self.assertEqual(self.a.post("/api/layouts", json={"name": "Small cafe", "draft": draft}).status_code, 201)
        self.assertEqual(self.a.get("/api/layouts").json["layouts"][0]["draft"]["room"], draft["room"])
        preview = self.a.post("/api/quote-preview", json={"draft": draft}).json
        self.assertEqual((preview["totalCents"], preview["lines"]), (0, []))

        draft["items"] = [{"key": "worktable", "product": "MET-WTH-2430", "x": 0, "y": 240, "rotation": 0}]
        saved = self.a.post("/api/quotes", json={"requestId": "one-worktable", "draft": draft})
        self.assertEqual(saved.status_code, 201)
        snapshot = self.a.get("/api/quotes/" + saved.json["id"]).json
        self.assertEqual(snapshot["draft"]["room"]["template"], "cafe")
        self.assertEqual(snapshot["draft"]["room"]["furniture"], draft["room"]["furniture"])
        self.assertEqual(snapshot["quote"]["totalCents"], 54400)
        self.assertEqual([line["qty"] for line in snapshot["quote"]["lines"]], [1])

    def test_private_records_shared_stock_and_stable_quote(self):
        draft = empty_draft()
        draft["cart"] = [{"product": "MET-WTH-2430", "qty": 2}]
        stock_url = "/api/inventory/MET-WTH-2430"
        self.a.put(stock_url, json={"onHand": 1, "eta": "2030-04-16", "version": 0})
        self.a.put("/api/draft", json={"version": 0, "draft": draft})
        lid = self.a.post("/api/layouts", json={"name": "后厨", "draft": draft}).json[
            "id"
        ]
        body = {"requestId": "same-request", "draft": draft}
        qid = self.a.post("/api/quotes", json=body).json["id"]
        self.assertEqual(self.a.post("/api/quotes", json=body).json["id"], qid)
        self.assertEqual(self.b.get("/api/quotes/" + qid).status_code, 404)
        self.assertEqual(self.b.get("/api/layouts").json["layouts"], [])
        self.assertEqual(self.b.get("/api/draft").json["draft"]["cart"], [])
        self.assertEqual(self.b.delete("/api/layouts/" + lid, json={}).status_code, 404)
        self.assertEqual(
            self.b.get("/api/inventory").json["inventory"]["MET-WTH-2430"]["onHand"], 1
        )
        self.b.put(stock_url, json={"onHand": 20, "version": 1})
        self.assertEqual(
            self.a.put(stock_url, json={"onHand": 30, "version": 1}).status_code, 409
        )
        self.assertEqual(
            self.a.get("/api/quotes/" + qid).json["quote"]["lines"][0]["onHand"], 1
        )


if __name__ == "__main__":
    unittest.main()
