"""Read user-supplied inquiry sources locally, preserving workbook cell addresses."""
import base64
import csv
import io
import json
from datetime import date, datetime
from pathlib import Path
import re
import unicodedata
import zipfile

from business import Invalid

INQUIRY_EXAMPLES = json.loads(
    (Path(__file__).resolve().parents[1] / "shared" / "inquiry-emails.json").read_text(encoding="utf-8")
)


HEADERS = {
    "sku": ("sku", "model", "model no", "part number", "item number", "item no", "product code", "code", "ref", "reference", "modelo", "codigo", "referencia", "型号", "型號", "货号", "貨號", "商品编码", "商品編碼", "料号", "料號"),
    "qty": ("qty", "quantity", "units", "pieces", "pcs", "order qty", "cantidad", "cant", "unidades", "piezas", "数量", "數量", "订购数量", "訂購數量", "需求量"),
    "description": ("description", "product", "item", "name", "item description", "descripcion", "producto", "articulo", "nombre", "描述", "品名", "名称", "名稱", "商品", "产品名称", "產品名稱", "规格", "規格"),
}


def norm(value):
    text = unicodedata.normalize("NFKD", str(value).lower())
    return "".join(c for c in text if c.isalnum())


def detect_language(text):
    if re.search("[詢購臺數價請檯貨體備聯謝]", text):
        return "zh-TW"
    if re.search("[\u3400-\u9fff]", text):
        return "zh-CN"
    if re.search(r"[¿¡ñ]|\b(hola|mesa[s]?|precio|cantidad|unidades|modelo|cotizaci[oó]n|necesitamos|equipamiento)\b", text, re.I):
        return "es"
    return "en"


def sheet_data(name, rows, merges=()):
    if len(rows) > 3000 or any(len(r) > 128 for r in rows) or sum(map(len, rows)) > 100000:
        raise Invalid("Workbook sheet exceeds the preview limit (3,000 rows or 100,000 cells).")
    def value(v):
        if v is None:
            return ""
        if isinstance(v, (datetime, date)):
            return v.isoformat()
        return str(v).strip() if not isinstance(v, str) else v
    grid = [[value(v) for v in row] for row in rows]
    for row in grid:
        while row and not row[-1]:
            row.pop()
    while grid and not grid[-1]:
        grid.pop()
    candidates = {key: {norm(h) for h in words} for key, words in HEADERS.items()}
    best = {"header": 0, "sku": -1, "qty": -1, "description": -1}
    score = 0
    for index, row in enumerate(grid[:40]):
        found = {}
        for col, cell in enumerate(row):
            for key, aliases in candidates.items():
                if any(norm(w) in aliases for w in re.split(r"[/／|()（）\n]",cell) if w.strip()):
                    found.setdefault(key,col)
        weight = len(found) + ("qty" in found)
        if weight > score:
            score = weight
            best = {"header":index, **{k: found.get(k,-1) for k in HEADERS}}
    return {"name":name, "rows":grid, "merges":list(merges), "mapping":best}


def workbook(file):
    from openpyxl import load_workbook
    name = str(file.get("name",""))[:180]
    try:
        raw = base64.b64decode(file.get("bytes",""), validate=True)
        if not raw or len(raw) > 8_000_000:
            raise Invalid("Each workbook must be between 1 byte and 8 MB.")
        if name.lower().endswith(".csv"):
            try:
                content=raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                content=raw.decode("gb18030")
            try:
                dialect=csv.Sniffer().sniff(content[:8192],delimiters=",;\t")
            except csv.Error:
                dialect=csv.excel
            sheets=[sheet_data(name.rsplit(".",1)[0],list(csv.reader(io.StringIO(content),dialect)))]
        elif name.lower().endswith(".xls"):
            import xlrd
            book=xlrd.open_workbook(file_contents=raw,on_demand=True)
            try:
                if book.nsheets>30: raise Invalid("A workbook can contain up to 30 sheets.")
                sheets=[]
                for s in book.sheets():
                    if s.nrows>3000 or s.ncols>128 or s.nrows*s.ncols>100000:
                        raise Invalid("The worksheet exceeds the local preview limit.")
                    rows=[[int(v) if isinstance(v,float) and v.is_integer() else v for v in s.row_values(i)] for i in range(s.nrows)]
                    sheets.append(sheet_data(s.name,rows))
            finally:
                book.release_resources()
        elif name.lower().endswith((".xlsx",".xlsm")):
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                if len(archive.infolist())>2500 or sum(z.file_size for z in archive.infolist())>48_000_000:
                    raise Invalid("This workbook is too large to preview locally.")
            book=load_workbook(io.BytesIO(raw),data_only=True,keep_links=False)
            try:
                if len(book.worksheets)>30: raise Invalid("A workbook can contain up to 30 sheets.")
                sheets=[]
                for s in book.worksheets:
                    if s.max_row>3000 or s.max_column>128 or s.max_row*s.max_column>100000:
                        raise Invalid("The worksheet exceeds the local preview limit.")
                    sheets.append(sheet_data(s.title,list(s.values),[str(m) for m in s.merged_cells.ranges]))
            finally:
                book.close()
        else:
            raise Invalid("Choose an .xlsx, .xls, .xlsm or .csv file.")
    except Invalid:
        raise
    except Exception as exc:
        raise Invalid("Cannot open this workbook: "+name) from exc
    if not sheets:
        raise Invalid("This workbook has no worksheets.")
    lang=detect_language(" ".join(c for sheet in sheets for row in sheet["rows"][:12] for c in row))
    return {"kind":"workbook","name":name,"lang":lang,"sheets":sheets}


def read_sources(payload):
    text=payload.get("text") or ""
    if not isinstance(text,str) or len(text)>60000:
        raise Invalid("The pasted message exceeds 60,000 characters.")
    files=payload.get("files") or []
    if not isinstance(files,list) or len(files)>10:
        raise Invalid("Up to ten attachments can be imported together.")
    docs=[]
    if text.strip():
        lang=detect_language(text)
        source={"kind":"text","name":"","lang":lang,"text":text}
        bodies=INQUIRY_EXAMPLES["manual"]["bodies"]
        if lang!="en" and text.strip().splitlines()==bodies[lang]:
            source["translation"]="\n".join(bodies["en"])
        docs.append(source)
    notes=payload.get("notes",[])
    if not isinstance(notes,list) or len(notes)>3:
        raise Invalid("Choose up to three additional text sources.")
    for note in notes:
        if not isinstance(note,dict) or not isinstance(note.get("text"),str) or len(note["text"])>60000:
            raise Invalid("Invalid text source.")
        body=note["text"]
        if body.strip():
            docs.append({"kind":"text","name":str(note.get("name") or "")[:120],"lang":detect_language(body),"text":body})
    docs.extend(workbook(f) for f in files)
    if not docs:
        raise Invalid("Paste text or attach a workbook.")
    return docs
