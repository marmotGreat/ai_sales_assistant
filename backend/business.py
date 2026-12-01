"""Catalog matching, validation and quote calculations used by the local API."""

from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import re
import unicodedata
from product_catalog import load_catalog, load_room_materials

DATA = Path(__file__).resolve().parent / "data"
PRODUCTS = load_catalog()
ROOM_MATERIALS = load_room_materials()
BY_ID = {p["id"]: p for p in [*PRODUCTS, *ROOM_MATERIALS]}
BY_SKU = defaultdict(list)
FURNITURE = json.loads((DATA.parents[1] / "shared" / "dining-furniture.json").read_text(encoding="utf-8"))
for product in PRODUCTS:
    BY_SKU[product["sku"]].append(product)

# Examples only. Amounts are integer US cents and percentages are whole numbers.
POLICY = {
    "currency": "USD",
    "discounts": [0, 5, 10],
    "defaultDiscount": 0,
    "mockFreightCents": 5000,
    "freightIncluded": False,
}
FAMILIES = {
    "重型": "heavy duty",
    "经济型": "economy",
    "工作台": "work table",
    "水槽": "sink",
    "水池": "sink",
    "水龙头": "faucet",
    "龙头": "faucet",
    "置物架": "shelving",
    "层架": "shelving",
    "壁架": "wall shelf",
    "冰槽": "ice bin",
    "冰桶": "ice bin",
    "保温": "warmer",
    "酒架": "liquor",
    "配件": "parts",
    "mesa": "table",
    "fregadero": "sink",
    "grifo": "faucet",
    "estante": "shelf",
    "calentador": "warmer",
}
MODEL = re.compile(
    r"(?<![a-z0-9])(?:MET|FLO|LIT)-[a-z0-9]+(?:-[a-z0-9]+)*(?:#\d+)?", re.I
)


class Invalid(ValueError):
    pass


def integer(value, label, minimum=0, maximum=9999):
    if type(value) is not int or not minimum <= value <= maximum:
        raise Invalid(f"{label}须为 {minimum} 至 {maximum} 的整数。")
    return value


def number(value, label, minimum, maximum):
    if (
        type(value) not in (float, int)
        or not math.isfinite(value)
        or not minimum <= value <= maximum
    ):
        raise Invalid(f"{label}超出可用范围。")
    return round(value, 4)


def short(value, limit=160):
    if not isinstance(value, str) or len(value) > limit:
        raise Invalid(f"文字字段须在 {limit} 个字符以内。")
    return value.strip()


def obj(value):
    if not isinstance(value, dict):
        raise Invalid("数据须为对象。")
    return value


def small_list(value, limit):
    if not isinstance(value, list) or len(value) > limit:
        raise Invalid(f"明细最多 {limit} 行。")
    return value


def ident(value):
    key = short(value, 80)
    if key not in BY_ID:
        raise Invalid("商品型号不在附件目录中。")
    return key


def empty_draft():
    return {
        "mode": "quick",
        "room": {"width": 360, "depth": 480, "door": "bottom", "position": 0.5},
        "items": [],
        "cart": [],
        "project": "",
        "company": "",
        "contact": "",
        "shipTo": "",
        "liftgate": False,
        "limited": False,
        "discount": POLICY["defaultDiscount"],
    }


def validate_layout(room, items, *, room_limits=(120, 1440)):
    room = obj(room)
    if room.get("door") not in ("top", "bottom", "left", "right"):
        raise Invalid("入口墙面无效。")
    dimensions = {
        "width": number(room.get("width"), "房间宽度", *room_limits),
        "depth": number(room.get("depth"), "房间长度", *room_limits),
        "door": room["door"],
    }
    wall = "width" if room["door"] in ("top", "bottom") else "depth"
    # Keep older 5–95% drafts valid and allow a 36-inch opening to reach a corner.
    inset = min(0.05, 18 / dimensions[wall])
    position = number(room.get("position"), "门位置", 0, 1)
    if not round(inset, 4) <= position <= round(1 - inset, 4):
        raise Invalid("门位置超出可用范围。")
    dimensions["position"] = position
    if room.get("priceSource") is not None:
        if room["priceSource"] != "pdf":
            raise Invalid("未知的设备价格来源。")
        dimensions["priceSource"] = "pdf"
    if room.get("template") is not None:
        presets = {"cafe": (240, 360), "diner": (360, 480), "grill": (480, 600)}
        template = short(room["template"], 16)
        if presets.get(template) != (dimensions["width"], dimensions["depth"]):
            raise Invalid("所选房型与房间尺寸不一致。")
        dimensions["template"] = template
    keys = set()

    def placement(raw, furniture=False):
        item = obj(raw)
        key = short(item.get("key"), 80)
        pid = short(item.get("product"), 80)
        valid = pid in FURNITURE if furniture else pid in BY_ID and BY_ID[pid]["placeable"]
        if not key or key in keys or not valid:
            raise Invalid("该摆件缺少独立标识或可核对的设备尺寸。")
        angle = item.get("rotation")
        if type(angle) is not int or angle not in (0, 90, 180, 270):
            raise Invalid("旋转角度无效。")
        keys.add(key)
        return {
            "key": key,
            "product": pid,
            "x": number(item.get("x"), "横坐标", 0, room_limits[1]),
            "y": number(item.get("y"), "纵坐标", 0, room_limits[1]),
            "rotation": angle,
        }

    pieces = [placement(item) for item in small_list(items, 400)]
    if "furniture" in room:
        dimensions["furniture"] = [placement(item, furniture=True) for item in small_list(room["furniture"], 400)]
    return {"room": dimensions, "items": pieces}


def validate_draft(raw):
    d = empty_draft()
    src = obj(raw)
    if src.get("mode") not in ("plan", "quick"):
        raise Invalid("未知下单方式。")
    d["mode"] = src["mode"]
    d.update(validate_layout(src.get("room"), src.get("items")))
    counts = Counter()
    for row in small_list(src.get("cart"), 600):
        row = obj(row)
        key = ident(row.get("product"))
        counts[key] += integer(row.get("qty"), "数量", 1)
        if counts[key] > 9999:
            raise Invalid("单一购物车型号数量不能超过 9999。")
    d["cart"] = [{"product": key, "qty": qty} for key, qty in counts.items()]
    for k in ("project", "company", "contact", "shipTo"):
        d[k] = short(src.get(k, ""))
    for k in ("liftgate", "limited"):
        if type(src.get(k, False)) is not bool:
            raise Invalid("配送条件无效。")
        d[k] = src.get(k, False)
    pct = integer(src.get("discount"), "模拟折扣", 0, 100)
    if pct not in POLICY["discounts"]:
        raise Invalid("请选择已配置的模拟折扣。")
    d["discount"] = pct
    return d


def fold(value):
    return unicodedata.normalize("NFKC", value).lower()


def search(value, products=PRODUCTS):
    query = fold(value).strip()
    if not query:
        return []
    for zh, en in FAMILIES.items():
        query = query.replace(zh, " " + en + " ")
    query = re.sub(
        r"\b(tables|sinks|stools|faucets|shelves)\b",
        lambda m: {"shelves": "shelf"}.get(m[0], m[0][:-1]),
        query,
    )
    words = [
        w
        for w in re.findall(r"[a-z0-9]+|[\u4e00-\u9fff]+", query)
        if w
        not in {
            "please",
            "need",
            "want",
            "with",
            "and",
            "the",
            "i",
            "we",
            "a",
            "in",
            "of",
            "个",
            "台",
            "件",
            "需要",
        }
    ]
    if not words:
        return []
    hits = []
    for p in products:
        name = fold(p["sku"] + " " + p["name"])
        bag = name + " " + fold(p["category"] + " " + p["detail"])
        if all(w in bag for w in words):
            rank = (
                p["sku"].lower() != query,
                not p["sku"].lower().startswith(query),
                -sum(w in name for w in words),
                p["priceCents"],
                p["id"],
            )
            hits.append((rank, p))
    return [p for _, p in sorted(hits, key=lambda v: v[0])]


def parse_request(text, email=False):
    if not isinstance(text, str) or len(text) > 20000:
        raise Invalid("每次最多解析 20,000 个字符。")
    facts = {}
    missed = []
    choices = []
    merged = {}
    source = unicodedata.normalize("NFKC", text).replace("×", "x")
    if email:
        labels = {
            "project": "project(?: name)?|job|proyecto|项目(?:名称)?",
            "shipTo": "ship(?:ping)? to|deliver to|entrega a|发货至|收货(?:地址|地)?",
            "company": "company|公司",
            "contact": "contact|联系人",
        }
        for key, pattern in labels.items():
            m = re.search(
                r"(?:^|[.;。]\s*)\s*(?:" + pattern + r")\s*[:：]\s*([^\n;。]{1,140})",
                source,
                re.I | re.M,
            )
            if m:
                facts[key] = m[1].strip(" .")
        if "shipTo" not in facts:
            m = re.search(
                r"\b(?:ship|deliver) to\s+([\w .\'-]+,\s*[A-Z]{2})\b", source, re.I
            )
            if m:
                facts["shipTo"] = m[1].strip()
        m = re.search(
            r"(?:^|\n)\s*(?:thanks|regards|best regards|gracias|saludos|谢谢|此致)[!,，.。 ]*\n(.+?)(?:\r?\n([^\n]+))?\s*$",
            source,
            re.M | re.I,
        )
        if m:
            facts.setdefault("contact", m[1].strip())
            if m[2]:
                facts.setdefault("company", m[2].strip())
            source = source[: m.start()]
        facts["liftgate"] = bool(
            re.search(r"lift\s?gate|no (?:loading )?dock|尾板", source, re.I)
        )
        facts["limited"] = bool(re.search(r"limited access|受限", source, re.I))
    for row in re.split(
        r"\r?\n|[;；。]|\s+(?:and|plus|y)\s+|[、，,](?=\s*(?:\d+\s*(?:台|件|个)\s*\D|(?:MET|FLO|LIT)-))",
        source,
        flags=re.I,
    ):
        row = re.sub(r"^\s*(?:[•*]\s*|-\s+)", "", row).strip()
        if not row or row.lower().replace(" ", "") in (
            "sku,qty",
            "sku,quantity",
            "型号,数量",
        ):
            continue
        if (
            email
            and re.match(
                r"^(?:project|job|ship(?:ping)? to|company|contact|项目|收货|联系人|公司|subject|from|to|hi\b|dear\b)",
                row,
                re.I,
            )
            and not MODEL.search(row)
        ):
            continue
        found = list(MODEL.finditer(row))
        if len(found) > 1:
            missed.append(row)
            continue
        if found:
            model = found[0].group().upper()
            matches = (
                [BY_ID[model]]
                if "#" in model and model in BY_ID
                else BY_SKU.get(model, [])
            )
            segment = (row[: found[0].start()] + " " + row[found[0].end() :]).strip()
            quantity = re.search(
                r"(?:^|[\s,x:=])\s*([+-]?\d+(?:\.\d+)?)(?:\s*[台件个x])?(?:$|[\s,])",
                segment,
                re.I,
            )
        else:
            quantity = re.match(
                r"(?:qty\s*[:=]?\s*)?([+-]?\d+(?:\.\d+)?)\s*(?:台|件|个|pcs\b|x\b)?\s*",
                row,
                re.I,
            )
            matches = search(row[quantity.end() :] if quantity else row)
        if quantity and not re.fullmatch(r"[1-9]\d{0,3}", quantity[1]):
            missed.append(row)
            continue
        qty = int(quantity[1]) if quantity else 1
        if qty < 1 or not matches:
            if not email or found or re.match(r"^\d", row):
                missed.append(row)
            continue
        if len(matches) > 1:
            choices.append(
                {"text": row, "qty": qty, "candidates": [p["id"] for p in matches[:20]]}
            )
            continue
        key = matches[0]["id"]
        line = merged.setdefault(key, {"product": key, "qty": 0, "sure": True})
        if line["qty"] + qty > 9999:
            missed.append(row)
            continue
        line["qty"] += qty
        line["sure"] = line["sure"] and quantity is not None
    return {
        "lines": list(merged.values()),
        "choices": choices,
        "missed": missed,
        "facts": facts,
    }


def calculate(draft, stocks):
    counts = Counter({row["product"]: row["qty"] for row in draft["cart"]})
    counts.update(item["product"] for item in draft["items"])
    rows = []
    for key, qty in counts.items():
        p = BY_ID[key]
        stock = stocks.get(key) or {}
        each = (p["priceCents"] * (100 - draft["discount"]) + 50) // 100
        on_hand = stock.get("onHand")
        rows.append(
            {
                "product": key,
                "sku": p["sku"],
                "name": p["name"],
                "detail": p["detail"],
                "category": p["category"],
                "qty": qty,
                "listCents": p["priceCents"],
                "netUnitCents": each,
                "lineCents": each * qty,
                "onHand": on_hand,
                "eta": stock.get("eta"),
                "stockStatus": "unknown"
                if on_hand is None
                else "in"
                if on_hand >= qty
                else "short",
            }
        )
    gross = sum(r["listCents"] * r["qty"] for r in rows)
    total = sum(r["lineCents"] for r in rows)
    return {
        "lines": rows,
        "currency": "USD",
        "subtotalCents": gross,
        "discountPct": draft["discount"],
        "discountCents": gross - total,
        "totalCents": total,
        "mockFreightCents": POLICY["mockFreightCents"] if rows else 0,
        "freightIncluded": False,
        "terms": "运费另计",
    }
