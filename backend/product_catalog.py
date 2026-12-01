"""Persistent product master shared by planning, catalog search and quotation."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
from time import time

DATA = Path(__file__).resolve().parent / "data"
FIELDS = (
    ("id", "id"), ("sku", "sku"), ("name", "name"), ("category", "category"),
    ("detail", "detail"), ("price_cents", "priceCents"), ("price_basis", "priceBasis"),
    ("width_in", "widthIn"), ("depth_in", "depthIn"), ("height_in", "heightIn"),
    ("pdf_page", "pdfPage"), ("printed_page", "printedPage"), ("placeable", "placeable"),
)
SCHEMA = """
CREATE TABLE IF NOT EXISTS catalog_products(
    id TEXT PRIMARY KEY NOT NULL, sku TEXT NOT NULL COLLATE NOCASE, name TEXT NOT NULL,
    category TEXT NOT NULL, detail TEXT NOT NULL, price_cents INTEGER NOT NULL CHECK(price_cents >= 0),
    price_basis TEXT NOT NULL, width_in REAL, depth_in REAL, height_in REAL,
    pdf_page INTEGER, printed_page INTEGER, placeable INTEGER NOT NULL CHECK(placeable IN (0,1))
);
CREATE INDEX IF NOT EXISTS catalog_products_sku ON catalog_products(sku);
CREATE TABLE IF NOT EXISTS catalog_imports(source TEXT PRIMARY KEY, sha256 TEXT NOT NULL, imported_at INTEGER NOT NULL);
"""


def load_catalog(database=None, seed=DATA / "catalog.json"):
    database = Path(database or os.environ.get("QUOTE_PROTOTYPE_DB") or DATA / "ui-prototypes.sqlite3")
    database.parent.mkdir(parents=True, exist_ok=True)
    source = seed.read_bytes()
    digest = hashlib.sha256(source).hexdigest()
    columns = ", ".join(column for column, _ in FIELDS)
    db = sqlite3.connect(database, timeout=15)
    try:
        db.executescript(SCHEMA)
        with db:
            db.execute("BEGIN IMMEDIATE")
            previous = db.execute("SELECT sha256 FROM catalog_imports WHERE source=?", (seed.name,)).fetchone()
            if previous != (digest,):
                entries = json.loads(source)
                updates = ", ".join(f"{col}=excluded.{col}" for col, _ in FIELDS if col != "id")
                marks = ", ".join("?" for _ in FIELDS)
                db.executemany(f"INSERT INTO catalog_products ({columns}) VALUES ({marks}) "
                               f"ON CONFLICT(id) DO UPDATE SET {updates}",
                               ([entry[key] for _, key in FIELDS] for entry in entries))
                db.execute("INSERT INTO catalog_imports VALUES (?,?,?) ON CONFLICT(source) DO UPDATE SET "
                           "sha256=excluded.sha256, imported_at=excluded.imported_at", (seed.name,digest,int(time()*1000)))
            result = []
            for row in db.execute(f"SELECT {columns} FROM catalog_products ORDER BY rowid"):
                product = {key: value for (_, key), value in zip(FIELDS, row)}
                product["placeable"] = bool(product["placeable"])
                result.append(product)
            return result
    finally:
        db.close()


def load_room_materials(database=None):
    """Import the separately priced demo finishes without changing any PDF catalog rows."""
    database = Path(database or os.environ.get("QUOTE_PROTOTYPE_DB") or DATA / "ui-prototypes.sqlite3")
    database.parent.mkdir(parents=True, exist_ok=True)
    seed = DATA.parents[1] / "shared" / "room-materials.json"
    source = seed.read_bytes()
    digest = hashlib.sha256(source).hexdigest()
    db = sqlite3.connect(database, timeout=15)
    try:
        db.executescript(SCHEMA + """
            CREATE TABLE IF NOT EXISTS room_material_options(
                sku TEXT PRIMARY KEY, family TEXT NOT NULL, position INTEGER NOT NULL,
                family_names TEXT NOT NULL, finish_names TEXT NOT NULL, swatch TEXT NOT NULL,
                price_cents INTEGER NOT NULL CHECK(price_cents > 0)
            );
        """)
        with db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT sha256 FROM catalog_imports WHERE source=?", (seed.name,)).fetchone() != (digest,):
                data = json.loads(source)
                for family, group in data["families"].items():
                    for position, (code, cents) in enumerate(group["prices"].items()):
                        finish = data["finishes"][code]
                        db.execute("""INSERT INTO room_material_options VALUES (?,?,?,?,?,?,?)
                            ON CONFLICT(sku) DO UPDATE SET position=excluded.position, family_names=excluded.family_names,
                            finish_names=excluded.finish_names, swatch=excluded.swatch, price_cents=excluded.price_cents""",
                            (f"{family}-{code}", family, position, json.dumps(group["names"], ensure_ascii=False),
                             json.dumps(finish["names"], ensure_ascii=False), finish["swatch"], cents))
                db.execute("INSERT OR REPLACE INTO catalog_imports VALUES (?,?,?)", (seed.name, digest, int(time()*1000)))
            products = []
            for sku, family, position, names, finishes, swatch, cents in db.execute(
                "SELECT sku,family,position,family_names,finish_names,swatch,price_cents FROM room_material_options ORDER BY rowid"
            ):
                names, finishes = json.loads(names), json.loads(finishes)
                products.append({"id": sku, "sku": sku, "name": names[0], "detail": finishes[0],
                    "category": "Room furnishings", "priceCents": cents, "priceBasis": "demo",
                    "placeable": False, "widthIn": None, "depthIn": None, "heightIn": None,
                    "roomMaterial": {"family": family, "position": position, "names": names, "finishes": finishes, "swatch": swatch}})
            return products
    finally:
        db.close()


def listing(products):
    return [{k: v for k, v in product.items() if k not in ("printedPage", "pdfPage")} for product in products]
