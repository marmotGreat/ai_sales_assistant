"""Render the customer's PDF from the same frozen prices as the quotation."""
from datetime import datetime, timezone
from functools import lru_cache
from io import BytesIO
import json
import os
from pathlib import Path
from xml.sax.saxutils import escape

import reportlab
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import KeepTogether, LongTable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from business import BY_ID


LABELS = {
    "en": ("Quotation", "Project", "Reference", ("Product Name", "Description", "Model ID", "Qty", "Unit Price", "Net Amount"),
           "Subtotal before discount", "Discount", "Merchandise total", "Freight quoted separately.", "Page"),
    "es": ("Cotización", "Proyecto", "Referencia", ("Producto", "Descripción", "ID de modelo", "Cant.", "Precio unitario", "Importe neto"),
           "Subtotal antes del descuento", "Descuento", "Total de productos", "El flete se cotiza por separado.", "Página"),
    "zh-CN": ("商品报价单", "项目", "询价主题", ("商品名", "描述", "Model ID", "数量", "单价", "折后金额"),
              "折前商品合计", "折扣", "商品合计", "运费另计。", "第 %d 页"),
    "zh-TW": ("商品報價單", "專案", "詢價主旨", ("商品名", "描述", "Model ID", "數量", "單價", "折後金額"),
              "折前商品合計", "折扣", "商品合計", "運費另計。", "第 %d 頁"),
}
DETAIL_LABELS = {
    "en": ("Before discount", "Category totals after discount", "Other items", 0),
    "zh-CN": ("折前", "各品类折后合计", "其他商品", 1),
    "zh-TW": ("折前", "各品類折後合計", "其他商品", 2),
    "es": ("Antes del descuento", "Totales por categoría con descuento", "Otros artículos", 3),
}
SHARED = Path(__file__).resolve().parents[1] / "shared"
CATEGORIES = json.loads((SHARED / "product-categories.json").read_text(encoding="utf-8"))
TITLES = json.loads((SHARED / "product-titles.json").read_text(encoding="utf-8"))
REPLY_COLUMNS = json.loads((SHARED / "quote-reply-columns.json").read_text(encoding="utf-8"))
INK = colors.HexColor("#19231e")
MUTED = colors.HexColor("#505e55")
LINE = colors.HexColor("#cfd6d0")


def line_amount(row, discount):
    return ((row["unit"] * (100-discount) + 50) // 100) * row["qty"]


def catalog_fields(product_id):
    product = BY_ID.get(product_id, {})
    return {"name": product.get("name", ""), "description": product.get("detail", ""),
            "modelId": product.get("sku") or product_id, "category": product.get("category", "")}


def money(cents):
    return f"\u0024{cents//100:,}.{cents%100:02d}"


@lru_cache(maxsize=3)
def fonts(script):
    if script == "latin":
        folder = Path(reportlab.__file__).parent / "fonts"
        for name, file in (("LX-Latin", "Vera.ttf"), ("LX-Latin-Bold", "VeraBd.ttf")):
            pdfmetrics.registerFont(TTFont(name, str(folder / file)))
        return "LX-Latin", "LX-Latin-Bold"
    folder = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    candidates = [("msjh.ttc", "msjhbd.ttc"), ("msyh.ttc", "msyhbd.ttc")]
    if script == "zh-CN":
        candidates.reverse()
    for regular, bold in candidates:
        if (folder / regular).is_file() and (folder / bold).is_file():
            names = ("LX-" + script, "LX-" + script + "-Bold")
            for name, file in zip(names, (regular, bold)):
                pdfmetrics.registerFont(TTFont(name, str(folder / file), subfontIndex=0))
            return names
    linux_font = Path("/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc")
    if linux_font.is_file():
        name = "LX-WenQuanYi"
        if name not in pdfmetrics.getRegisteredFontNames():
            pdfmetrics.registerFont(TTFont(name, str(linux_font), subfontIndex=0))
        return name, name
    name = "MSung-Light" if script == "zh-TW" else "STSong-Light"
    pdfmetrics.registerFont(UnicodeCIDFont(name))
    return name, name


def render_quote(snapshot, *, internal_preview=False):
    lang = snapshot["language"] if internal_preview else snapshot.get("replyLanguage", snapshot["language"])
    title, project, ref, columns, sub, off, total, freight, page = LABELS[lang]
    before, category_heading, other_items, language_index = DETAIL_LABELS[lang]
    text_keys = ("name", "description", "modelId") if internal_preview else ("name", "description")
    if not internal_preview:
        columns = REPLY_COLUMNS[lang]
    # Older receipts may have only the internal key, quantity and frozen unit price.
    items = [{**catalog_fields(r["product"]), **r} for r in snapshot["rows"]]
    context = snapshot["project"] + snapshot["title"] + "".join(
        (r.get(key) or "") for r in items for key in ("name", "description", "category"))
    script = lang if lang.startswith("zh-") else "zh-CN" if any("\u3000" <= c <= "\ufaff" for c in context) else "latin"
    regular, bold = fonts(script)
    latin, latin_bold = fonts("latin")
    meta = ParagraphStyle("context", fontName=regular, fontSize=10, leading=15,
                          wordWrap="CJK" if script != "latin" else None, textColor=MUTED)
    heading = ParagraphStyle("title", fontName=bold, fontSize=28, leading=35, textColor=INK)
    right = ParagraphStyle("number", fontName=regular, fontSize=9, leading=13, alignment=TA_RIGHT)
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4) if internal_preview else A4, leftMargin=43, rightMargin=43, topMargin=64,
                            bottomMargin=52, invariant=1, title=title+" "+snapshot["id"], author="AI Sales Agent")
    # The default page frame has six points of internal padding on either side.
    width = doc.width-12
    date = datetime.fromtimestamp(snapshot["issued"]/1000, timezone.utc).date().isoformat()

    def frame(canvas, document):
        w, h = document.pagesize
        canvas.saveState()
        canvas.setFillColor(INK)
        canvas.setFont(latin_bold, 13)
        canvas.drawString(49, h-39, "AI Sales Agent")
        canvas.setFont(latin, 9)
        canvas.drawRightString(w-49, h-39, date)
        canvas.setStrokeColor(LINE)
        canvas.line(49, h-48, w-49, h-48)
        canvas.line(49, 39, w-49, 39)
        canvas.setFont(latin, 8)
        canvas.setFillColor(MUTED)
        canvas.drawString(49, 25, snapshot["id"]+"  /  USD")
        label = page % document.page if "%d" in page else f"{page} {document.page}"
        canvas.setFont(regular, 8)
        canvas.drawRightString(w-49, 25, label)
        canvas.restoreState()

    story = [Paragraph(title, heading), Paragraph(snapshot["id"], ParagraphStyle("reference", parent=meta, fontName=latin)), Spacer(1, 12),
             Paragraph(escape(project+" · "+snapshot["project"]), meta)]
    if snapshot["title"] and snapshot["title"] != snapshot["project"]:
        story.append(Paragraph(escape(ref+" · "+snapshot["title"]), meta))
    story.append(Spacer(1, 16))
    discount = snapshot.get("discount", 0)
    item_style = ParagraphStyle("item", fontName=latin, fontSize=9, leading=13, textColor=INK)
    cjk_item_style = ParagraphStyle("cjk-item", parent=item_style, fontName=regular, wordWrap="CJK")
    net_style = ParagraphStyle("line-net", parent=right, fontName=latin_bold, textColor=INK)
    gross_style = ParagraphStyle("line-gross", parent=right, fontSize=7.5, leading=11, textColor=MUTED)
    rows = [columns]
    numeric_start = len(text_keys)
    numeric_widths = [pdfmetrics.stringWidth(label, bold, 9) for label in columns[numeric_start:]]
    subtotal = 0
    categories = {}
    for r in items:
        gross, net = r["unit"] * r["qty"], line_amount(r, discount)
        subtotal += gross
        category = r["category"]
        categories[category] = categories.get(category, 0) + net
        text = []
        material = BY_ID.get(r["product"], {}).get("roomMaterial")
        for key in text_keys:
            value = r[key] or "—"
            if material and key in ("name", "description"):
                labels = material["names" if key == "name" else "finishes"]
                if value == labels[0]:
                    value = labels[language_index]
            if key == "name" and not internal_preview and language_index and value in TITLES:
                value = TITLES[value][language_index - 1]
            style = cjk_item_style if any("\u3000" <= ch <= "\ufaff" for ch in value) else item_style
            text.append(Paragraph(escape(value), style))
        numbers = [f"{r['qty']:,}"]
        if internal_preview:
            numbers.append(money(r["unit"]))
        numbers.append(money(net))
        for index, value in enumerate(numbers):
            number_font = latin_bold if index == len(numbers) - 1 else latin
            numeric_widths[index] = max(numeric_widths[index], pdfmetrics.stringWidth(value, number_font, 9))
        amounts = [Paragraph(numbers[-1], net_style)]
        if internal_preview:
            gross_label = before + " " + money(gross)
            numeric_widths[-1] = max(numeric_widths[-1], pdfmetrics.stringWidth(gross_label, regular, 7.5))
            amounts.append(Paragraph(gross_label, gross_style))
        rows.append([*text, *numbers[:-1], amounts])
    numeric_widths = [size + 20 for size in numeric_widths]
    model_widths = [width * .17] if internal_preview else []
    text_width = width - sum(model_widths) - sum(numeric_widths)
    table = LongTable(rows, colWidths=[text_width*.42, text_width*.58, *model_widths, *numeric_widths], repeatRows=1)
    table.setStyle(TableStyle([
        ("FONT", (0,0), (-1,-1), latin, 9), ("FONT", (0,0), (-1,0), bold, 9),
        ("BACKGROUND", (0,0), (-1,0), INK), ("TEXTCOLOR", (0,0), (-1,0), colors.white),
        ("ALIGN", (numeric_start,0), (-1,-1), "RIGHT"), ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
        ("TOPPADDING", (0,0), (-1,-1), 8), ("BOTTOMPADDING", (0,0), (-1,-1), 8),
        ("LEFTPADDING", (0,0), (-1,-1), 8), ("RIGHTPADDING", (0,0), (-1,-1), 8),
        ("LINEBELOW", (0,1), (-1,-1), .35, LINE),
    ]))
    story.append(table)
    category_rows = []
    for key, amount in categories.items():
        label = CATEGORIES[key][language_index] if key in CATEGORIES else key or other_items
        category_rows.append([Paragraph(escape(label), meta), money(amount)])
    category_table = Table(category_rows, colWidths=[width*.65, width*.35])
    category_table.setStyle(TableStyle([
        ("FONT", (1,0), (1,-1), latin, 10), ("ALIGN", (1,0), (1,-1), "RIGHT"),
        ("VALIGN", (0,0), (-1,-1), "MIDDLE"), ("LINEBELOW", (0,0), (-1,-1), .35, LINE),
    ]))
    category_title = ParagraphStyle("categories", parent=meta, fontName=bold, textColor=INK, keepWithNext=True)
    story.extend([Spacer(1, 12), Paragraph(category_heading, category_title), category_table])
    deduction = subtotal - snapshot["total"]
    totals = Table([[sub, money(subtotal)], [f"{off}  {discount}%", ("-" if deduction else "") + money(deduction)],
                    [total+"  (USD)", money(snapshot["total"])]], colWidths=[width*.53,width*.47])
    totals.setStyle(TableStyle([
        ("FONT", (0,0), (-1,-1), regular, 10), ("FONT", (0,2), (-1,2), bold, 15),
        ("FONT", (1,0), (1,1), latin, 10), ("FONT", (1,2), (1,2), latin_bold, 15),
        ("TEXTCOLOR", (0,0), (-1,-1), INK), ("ALIGN", (1,0), (1,-1), "RIGHT"),
        ("LINEABOVE", (0,2), (-1,2), .8, INK), ("TOPPADDING", (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6), ("TOPPADDING", (0,2), (-1,2), 9),
    ]))
    notes = [Paragraph(freight, right)]
    if any(r["category"] == "Room furnishings" for r in items):
        note = ("Furniture finishes use demo prices.", "家具材质采用演示价。", "家具材質採用示範價。",
                "Los acabados del mobiliario tienen precios de muestra.")[language_index]
        notes.append(Paragraph(note, right))
    story.append(KeepTogether([Spacer(1, 12), totals, Spacer(1, 6), *notes]))
    doc.build(story, onFirstPage=frame, onLaterPages=frame)
    return buf.getvalue()
