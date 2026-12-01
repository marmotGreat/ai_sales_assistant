import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from product_catalog import load_catalog, load_room_materials
from server import app, init_db


class ProductCatalogTest(unittest.TestCase):
    def test_restart_reads_master_rows_and_preserves_inventory(self):
        with tempfile.TemporaryDirectory() as folder:
            database = Path(folder) / "workspace.sqlite3"
            products = load_catalog(database)
            with closing(sqlite3.connect(database)) as db, db:
                db.execute("CREATE TABLE inventory(scope TEXT, product TEXT, qty INTEGER)")
                db.execute("INSERT INTO inventory VALUES ('test', 'MET-WT-2430', 19)")
                db.execute("UPDATE catalog_products SET name=?, price_cents=? WHERE id=?",
                           ("Updated work table", 41500, "MET-WT-2430"))
            reloaded = {row["id"]: row for row in load_catalog(database)}
            self.assertEqual(len(reloaded), len(products))
            table = reloaded["MET-WT-2430"]
            self.assertEqual((table["name"], table["priceCents"]), ("Updated work table", 41500))
            self.assertNotEqual(reloaded["LIT-AEHP36-ISDD"]["detail"], reloaded["LIT-AEHP36-ISDD#2"]["detail"])
            with closing(sqlite3.connect(database)) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM catalog_imports").fetchone(), (1,))
                self.assertEqual(db.execute("SELECT qty FROM inventory").fetchone(), (19,))

    def test_room_finishes_are_separate_persistent_options_with_distinct_unit_prices(self):
        with tempfile.TemporaryDirectory() as folder:
            database = Path(folder) / "workspace.sqlite3"
            equipment = load_catalog(database)
            materials = load_room_materials(database)
            families = {p["roomMaterial"]["family"] for p in materials}
            self.assertEqual((len(families), len(materials)), (9, 27))
            self.assertFalse({p["id"] for p in equipment} & {p["id"] for p in materials})
            for family in families:
                options = [p for p in materials if p["roomMaterial"]["family"] == family]
                self.assertEqual(len({p["priceCents"] for p in options}), len(options))
                self.assertTrue(all(len(p["roomMaterial"]["finishes"]) == 4 for p in options))
            with closing(sqlite3.connect(database)) as db, db:
                db.execute("UPDATE room_material_options SET price_cents=11500 WHERE sku='LX-CH-OAT'")
            reloaded = {p["id"]: p for p in load_room_materials(database)}
            self.assertEqual(reloaded["LX-CH-OAT"]["priceCents"], 11500)

    def test_product_lists_expose_the_same_equipment_without_document_metadata(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(app.config, DBPATH=str(Path(folder) / "accounts.sqlite3")):
            init_db()
            client = app.test_client()
            response = client.post("/api/register", json={"name": "Catalog test", "password": "only-for-tests"})
            self.assertEqual(response.status_code, 200)
            directory = client.get("/api/ui-demo?catalog=1").get_json()["products"]
            search = client.get("/api/catalog?q=MET-WT-2430").get_json()["products"]
        product = next(p for p in directory if p["id"] == "MET-WT-2430")
        self.assertIn(product, search)
        self.assertEqual((product["widthIn"], product["depthIn"], product["priceCents"]), (30, 24, 40200))
        self.assertFalse(any("pdfPage" in p or "printedPage" in p for p in directory + search))
