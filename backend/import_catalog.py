"""Regenerate the catalog from the supplied 2026 two-page-spread price book."""

import argparse
from decimal import Decimal
from fractions import Fraction
import json
from pathlib import Path
import re
import pdfplumber

SKU = re.compile(r"(?<![A-Za-z0-9])(?:MET|FLO|LIT)-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*")
PRICE = re.compile(r"\$\s*([\d,]+(?:\.\d{1,2})?)")
MEASURE = re.compile(
    r'(?<![A-Za-z])([DWH])\s*(\d+(?:\s*[- ]\s*\d+/\d+|/\d+|\.\d+)?)\s*[”"″]', re.I
)


def dimension(value):
    value = re.sub(r"\s*-\s*", " ", value.strip())
    return round(sum(float(Fraction(n)) for n in value.split()), 4)


def read_catalog(path):
    products = {}
    with pdfplumber.open(path) as book:
        for index, page in enumerate(book.pages, 1):
            for side in range(2):
                mid = page.width / 2
                half = page.crop((mid * side, 0, mid * (side + 1), page.height))
                category = title = ""
                basis = "LIST"
                for line in half.extract_text_lines(return_chars=True):
                    text = line["text"]
                    size = max((ch["size"] for ch in line["chars"]), default=0)
                    if 21 <= size < 24:
                        category = text.title()
                    if 16 <= size <= 18:
                        title = text
                    if "MODEL NO" in text.upper():
                        if "LIST PRICE" in text.upper():
                            basis = "LIST"
                        elif re.search(r"\bNET\b", text.upper()):
                            basis = "NET"
                    start = 0
                    for amount in PRICE.finditer(text):
                        before = text[start : amount.start()]
                        start = amount.end()
                        models = list(SKU.finditer(before))
                        if not models:
                            raise ValueError(
                                f"Unmatched price on PDF page {index}: {text}"
                            )
                        model = models[-1]
                        details = before[model.end() :].strip(" *\t")
                        dims = {
                            k.upper(): dimension(v) for k, v in MEASURE.findall(details)
                        }
                        sku = model.group().upper()
                        cents = int(Decimal(amount[1].replace(",", "")) * 100)
                        item = dict(
                            sku=sku,
                            name=title or category,
                            category=category,
                            detail=details,
                            priceCents=cents,
                            priceBasis=basis,
                            widthIn=dims.get("W"),
                            depthIn=dims.get("D"),
                            heightIn=dims.get("H"),
                            pdfPage=index,
                            printedPage=(index - 5) * 2 + 1 + side,
                        )
                        ident = sku
                        seq = 1
                        while ident in products:
                            seq += 1
                            ident = f"{sku}#{seq}"
                        item["id"] = ident
                        item["placeable"] = bool(
                            dims.get("W")
                            and dims.get("D")
                            and category != "Parts & Accessories"
                        )
                        products[ident] = item
    return list(products.values())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    args = parser.parse_args()
    catalog = read_catalog(args.pdf)
    target = Path(__file__).resolve().parent / "data" / "catalog.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        f"{len(catalog)} models, {sum(bool(p['widthIn'] and p['depthIn']) for p in catalog)} with explicit width and depth"
    )
