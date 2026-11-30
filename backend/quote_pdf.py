"""Render the customer's PDF from the same frozen prices as the quotation."""
from datetime import datetime, timezone
from functools import lru_cache
from io import BytesIO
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
           "Subtotal", "Discount", "Merchandise total", "Freight quoted separately.", "Page"),
    "es": ("Cotización", "Proyecto", "Referencia", ("Producto", "Descripción", "ID de modelo", "Cant.", "Precio unitario", "Importe neto"),
           "Subtotal", "Descuento", "Total de productos", "El flete se cotiza por separado.", "Página"),
    "zh-CN": ("商品报价单", "项目", "询价主题", ("商品名", "描述", "Model ID", "数量", "单价", "折后金额"),
              "商品小计", "折扣", "商品合计", "运费另计。", "第 %d 页"),
    "zh-TW": ("商品報價單", "專案", "詢價主旨", ("商品名", "描述", "Model ID", "數量", "單價", "折後金額"),
              "商品小計", "折扣", "商品合計", "運費另計。", "第 %d 頁"),
}
INK = colors.HexColor("#19231e")
MUTED = colors.HexColor("#505e55")
LINE = colors.HexColor("#cfd6d0")


def line_amount(row, discount):
    return ((row["unit"] * (100-discount) + 50) // 100) * row["qty"]


def catalog_fields(product_id):
    product = BY_ID.get(product_id, {})
    return {"name": product.get("name", ""), "description": product.get("detail", ""),
            "modelId": product.get("sku") or product_id}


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
    name = "MSung-Light" if script == "zh-TW" else "STSong-Light"
    pdfmetrics.registerFont(UnicodeCIDFont(name))
    return name, name


def render_quote(snapshot):
    lang = snapshot["language"]
    title, project, ref, columns, sub, off, total, freight, page = LABELS[lang]
    context = snapshot["project"] + snapshot["title"]
    script = lang if lang.startswith("zh-") else "zh-CN" if any("\u3000" <= c <= "\ufaff" for c in context) else "latin"
    regular, bold = fonts(script)
    meta = ParagraphStyle("context", fontName=regular, fontSize=10, leading=15,
                          wordWrap="CJK" if script != "latin" else None, textColor=MUTED)
    heading = ParagraphStyle("title", fontName=bold, fontSize=28, leading=35, textColor=INK)
    right = ParagraphStyle("number", fontName=regular, fontSize=9, leading=13, alignment=TA_RIGHT)
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), leftMargin=43, rightMargin=43, topMargin=64,
                            bottomMargin=52, invariant=1, title=title+" "+snapshot["id"], author="AI Sales Agent")
    # The default page frame has six points of internal padding on either side.
    width = doc.width-12
    date = datetime.fromtimestamp(snapshot["issued"]/1000, timezone.utc).date().isoformat()

    def frame(canvas, document):
        w, h = document.pagesize
        canvas.saveState()
        canvas.setFillColor(INK)
        canvas.setFont(bold, 13)
        canvas.drawString(49, h-39, "AI Sales Agent")
        canvas.setFont(regular, 9)
        canvas.drawRightString(w-49, h-39, date)
        canvas.setStrokeColor(LINE)
        canvas.line(49, h-48, w-49, h-48)
        canvas.line(49, 39, w-49, 39)
        canvas.setFont(regular, 8)
        canvas.setFillColor(MUTED)
        canvas.drawString(49, 25, snapshot["id"]+"  /  USD")
        label = page % document.page if "%d" in page else f"{page} {document.page}"
        canvas.drawRightString(w-49, 25, label)
        canvas.restoreState()

    story = [Paragraph(title, heading), Paragraph(snapshot["id"], meta), Spacer(1, 12),
             Paragraph(escape(project+" · "+snapshot["project"]), meta)]
    if snapshot["title"] and snapshot["title"] != snapshot["project"]:
        story.append(Paragraph(escape(ref+" · "+snapshot["title"]), meta))
    story.append(Spacer(1, 16))
    discount = snapshot.get("discount", 0)
    item_style = ParagraphStyle("item", fontName=regular, fontSize=9, leading=13, textColor=INK)
    rows = [columns]
    numeric_widths = [pdfmetrics.stringWidth(label, bold, 9) for label in columns[3:]]
    subtotal = 0
    for r in snapshot["rows"]:
        subtotal += r["unit"] * r["qty"]
        # Old snapshots contain only the internal catalog key and the quoted prices.
        fields = r if "modelId" in r else catalog_fields(r["product"])
        text = [Paragraph(escape(fields[key] or "—"), item_style) for key in ("name", "description", "modelId")]
        numbers = [f"{r['qty']:,}", money(r["unit"]), money(line_amount(r, discount))]
        numeric_widths = [max(size, pdfmetrics.stringWidth(value, regular, 9)) for size, value in zip(numeric_widths, numbers)]
        rows.append([*text, *numbers])
    numeric_widths = [size + 20 for size in numeric_widths]
    model_width = width * .17
    text_width = width - model_width - sum(numeric_widths)
    table = LongTable(rows, colWidths=[text_width*.42, text_width*.58, model_width, *numeric_widths], repeatRows=1)
    table.setStyle(TableStyle([
        ("FONT", (0,0), (-1,-1), regular, 9), ("FONT", (0,0), (-1,0), bold, 9),
        ("BACKGROUND", (0,0), (-1,0), INK), ("TEXTCOLOR", (0,0), (-1,0), colors.white),
        ("ALIGN", (3,0), (-1,-1), "RIGHT"), ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
        ("TOPPADDING", (0,0), (-1,-1), 8), ("BOTTOMPADDING", (0,0), (-1,-1), 8),
        ("LEFTPADDING", (0,0), (-1,-1), 8), ("RIGHTPADDING", (0,0), (-1,-1), 8),
        ("LINEBELOW", (0,1), (-1,-1), .35, LINE),
    ]))
    story.append(table)
    totals = Table([[sub, money(subtotal)], [f"{off}  {discount}%", money(subtotal-snapshot["total"])],
                    [total+"  (USD)", money(snapshot["total"])]], colWidths=[width*.53,width*.47])
    totals.setStyle(TableStyle([
        ("FONT", (0,0), (-1,-1), regular, 10), ("FONT", (0,2), (-1,2), bold, 15),
        ("TEXTCOLOR", (0,0), (-1,-1), INK), ("ALIGN", (1,0), (1,-1), "RIGHT"),
        ("LINEABOVE", (0,2), (-1,2), .8, INK), ("TOPPADDING", (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6), ("TOPPADDING", (0,2), (-1,2), 9),
    ]))
    story.append(KeepTogether([Spacer(1, 12), totals, Spacer(1, 6), Paragraph(freight, right)]))
    doc.build(story, onFirstPage=frame, onLaterPages=frame)
    return buf.getvalue()
