"""Send verified supplier inquiries from the operator's company mailbox."""
from contextlib import contextmanager
from dataclasses import dataclass, field
from email.errors import HeaderParseError
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from ipaddress import ip_address
import json
from pathlib import Path
import re
import smtplib
import ssl
from threading import Lock
from urllib.parse import urlsplit

from flask import abort, request
from business import BY_ID, Invalid
import prototype_store as store
import deepseek_client
import live_config
from mail_providers import active_provider


@dataclass(frozen=True)
class Mailbox:
    address: str
    host: str
    port: int
    security: str
    username: str
    password: str = field(repr=False)


_accounts = {}
_lock = Lock()
DAY = 86_400_000
DEMO_SENDS_PER_HOUR = 30
SHARED = Path(__file__).resolve().parents[1] / "shared"
TITLES = json.loads((SHARED / "product-titles.json").read_text(encoding="utf-8"))
SUBJECT_FORMAT = json.loads((SHARED / "supplier-subject.json").read_text(encoding="utf-8"))
TITLE_INDEX = {"zh-CN":0, "zh-TW":1, "es":2}
STANDARD_PROSE = {
    "en": ("Hello, please confirm the available quantity, earliest ship date and estimated delivery for the items below.", "Thank you."),
    "zh-CN": ("您好，请逐项确认以下商品的可供数量、最早发货日和预计到货日。", "谢谢！"),
    "zh-TW": ("您好，請逐項確認以下商品的可供數量、最早出貨日和預計到貨日。", "謝謝！"),
    "es": ("Hola, confirmen por artículo la cantidad disponible, la primera fecha de envío y la fecha estimada de entrega.", "Gracias."),
}


def local_only():
    if live_config.private_mode():
        return  # The deployment authenticates the operator before dispatching any route.
    host = urlsplit(request.host_url).hostname
    if not ip_address(request.remote_addr or "0.0.0.0").is_loopback or host not in ("localhost", "127.0.0.1", "::1"):
        abort(403, description="请在本机的报价助手中连接和使用公司邮箱。")


def account(scope):
    if not live_config.private_mode():
        with _lock:
            return _accounts.get(scope)
    provider = active_provider()
    sender = provider.address
    if not sender:
        return None
    with store.db() as con:
        owner = con.execute("SELECT 1 FROM private_mailboxes WHERE scope=? AND address=?",
                            (scope,sender.lower())).fetchone()
    if not owner:
        return None
    try:
        password = live_config.secret(provider.password_key)
    except OSError:
        return None
    if password:
        return Mailbox(sender,provider.smtp_host,465,"tls",sender,password)


def sending_account(scope, expected=None):
    box = account(scope)
    if not box:
        abort(409, description="服务端预设的发件邮箱暂不可用。")
    if expected is not None and (not isinstance(expected,str) or expected.strip().casefold()!=box.address.casefold()):
        abort(409, description="发件邮箱已变更，请刷新草稿后发送。")
    return box


def check_demo_send_rate(con, scope, now):
    if not live_config.shared_demo_view():
        return
    # Both send paths hold a write transaction while reserving the next delivery.
    count, = con.execute("""
        SELECT (SELECT count(*) FROM mail_items WHERE scope=:scope AND direction='out'
                    AND method='SMTP' AND stamp>:since)
             + (SELECT count(*) FROM customer_outbox WHERE scope=:scope AND started>:since)
             + (SELECT count(*) FROM supplier_deliveries WHERE scope=:scope AND started>:since)
    """, {"scope":scope, "since":now - 3_600_000}).fetchone()
    if count >= DEMO_SENDS_PER_HOUR:
        abort(429, description="The demo mailbox reached its hourly sending limit. Please try again later.")


def product_name(product, language):
    name = product.get("name", "")
    if language in TITLE_INDEX and name in TITLES:
        return TITLES[name][TITLE_INDEX[language]]
    return name


def inquiry_items(lines, language):
    items = []
    for index, line in enumerate(lines, 1):
        product = BY_ID.get(line["product"], {})
        name = product_name(product, language)
        description = " · ".join(filter(None, (name, product.get("detail")))) or product.get("category")
        label = description or f"{SUBJECT_FORMAT['languages'][language]['item']} {index}"
        items.append(" ".join(label.split()) + f" × {line['needed'] - line['onHand']}")
    return items


def inquiry_subject(lines, language):
    copy = SUBJECT_FORMAT["languages"][language]
    if not lines:
        return copy["title"]
    product = BY_ID.get(lines[0]["product"], {})
    name = " ".join(product_name(product, language).split())
    short_name = re.split(r",|\s+(?:for|para)\s+", name, maxsplit=1, flags=re.I)[0]
    short_name = re.sub(r'^\d+(?:[./-]\d+)*\s*(?:["”″]|英寸|英吋)\s*', "", short_name)
    short_name = re.sub(r"\s+de \d+(?:[.,/-]\d+)* pulgadas?$", "", short_name, flags=re.I).strip()
    prefix = copy["title"] + " · "
    total = len(lines)
    suffix = copy["additional"].format(total=total, more=total-1) if total > 1 else ""
    budget = SUBJECT_FORMAT["maxLength"] - len(prefix) - len(suffix)
    label = short_name or name or copy["item"]
    if len(label) > budget:
        clipped = label[:budget-1]
        words = clipped if label[budget-1] == " " else re.sub(r"\s+\S*$", "", clipped)
        label = words.rstrip() + "…"
    return prefix + label + suffix


def draft(scope, data):
    manufacturer = data.get("manufacturer") or ""
    language = data.get("language", "en")
    if not isinstance(manufacturer,str) or not isinstance(language,str) or language not in SUBJECT_FORMAT["languages"]:
        raise Invalid("请选择厂家和邮件语言。")
    with store.db() as con:
        lines = verified_lines(con,scope,data,manufacturer)
    items = inquiry_items(lines, language)
    subject = inquiry_subject(lines, language)
    content = deepseek_client.json_chat(
        "Draft a polite availability inquiry to a manufacturer in the specified language. Return JSON with string fields "
        "opening and closing. Opening asks for available quantity, earliest ship date and estimated delivery. "
        "The application inserts this supplier's verified product descriptions and quantities between these fields. "
        "Do not include or ask for product codes, model IDs or SKUs. Keep item details out of the opening and closing. "
        "Do not invent prices, email addresses, dates or delivery promises.",
        {"language":language,"itemCount":len(items)})
    limits = {"opening":1800,"closing":800}
    if any(not isinstance(content.get(k),str) or not 0<len(content[k].strip())<=limit for k,limit in limits.items()):
        raise deepseek_client.ModelError("模型返回的邮件草稿不完整，请重试。")
    for field, fallback in zip(("opening","closing"),STANDARD_PROSE[language]):
        text = content[field]
        codes = re.findall(r"\b[A-Z0-9]+(?:-[A-Z0-9]+)+(?:#\d+)?\b",text,re.I)
        if any(code.upper() in BY_ID for code in codes) or re.search(r"\b(SKU|model[ -]?ID)s?\b",text,re.I):
            content[field] = fallback
    with store.db() as con:
        verified_lines(con,scope,data,manufacturer)
        store.event(con,scope,data["inquiry"],"aiDraft","",subject,deepseek_client.engine_name() if deepseek_client.using_gpt() else "DeepSeek")
    return {"subject":subject, "body":"\n\n".join((content["opening"].strip(),"\n".join(items),content["closing"].strip()))}


def address(value):
    if not isinstance(value, str) or not 1 <= len(value) <= 254 or any(c in value for c in "\r\n\0"):
        raise Invalid("请填写有效的邮箱地址。")
    try:
        mailbox = Address(addr_spec=value.strip())
    except (ValueError, IndexError, HeaderParseError):
        raise Invalid("请填写有效的邮箱地址。") from None
    if not mailbox.domain or not mailbox.username:
        raise Invalid("请填写有效的邮箱地址。")
    return mailbox.addr_spec


@contextmanager
def connection(box):
    tls = ssl.create_default_context()
    client = (smtplib.SMTP_SSL(box.host, box.port, timeout=15, context=tls) if box.security == "tls"
              else smtplib.SMTP(box.host, box.port, timeout=15))
    try:
        if box.security == "starttls":
            client.starttls(context=tls)
        client.login(box.username, box.password)
        yield client
    finally:
        # A lost QUIT response does not invalidate an accepted DATA response.
        try:
            client.quit()
        except (OSError, smtplib.SMTPException):
            client.close()


def transport_error(exc):
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return "公司邮箱登录失败，请检查 SMTP 登录名、授权码及邮箱的 SMTP 发信权限。"
    if isinstance(exc, ssl.SSLError):
        return "邮件服务器的加密连接失败，请核对服务器地址、端口、证书及加密方式。"
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return "邮件服务器拒绝了收件地址，请检查厂家邮箱后重新发送。"
    if isinstance(exc, smtplib.SMTPResponseException):
        return f"邮件服务器拒绝请求（SMTP {exc.smtp_code}），请检查邮箱配置或发件权限。"
    return "无法连接公司邮件服务器，请检查服务器地址、端口和网络。"


def configure(scope, data):
    local_only()
    if live_config.private_mode():
        # Older clients can acknowledge the preset but cannot replace it for this workspace.
        if data == {"configured163": True}:
            return {"address": sending_account(scope).address}
        abort(409, description="工作台直接使用服务端预设的发件邮箱。")
    if data.get("disconnect") is True:
        with _lock:
            _accounts.pop(scope, None)
        return {"address": ""}
    sender = address(data.get("address"))
    host = data.get("host", "")
    port, security = data.get("port"), data.get("security")
    if not isinstance(host, str) or len(host) > 253 or not re.fullmatch(r"[a-zA-Z0-9.-]+", host):
        raise Invalid("请填写公司的 SMTP 服务器名称。")
    if type(port) is not int or not 1 <= port <= 65535 or security not in ("tls", "starttls"):
        raise Invalid("请检查 SMTP 端口和加密方式。")
    username, password = data.get("username") or sender, data.get("password")
    if not isinstance(username, str) or len(username) > 254 or not isinstance(password, str) or not 1 <= len(password) <= 2048:
        raise Invalid("请填写邮箱登录名和 SMTP 授权码。")
    box = Mailbox(sender, host, port, security, username, password)
    try:
        with connection(box):
            pass
    except (OSError, smtplib.SMTPException, UnicodeError, ValueError) as exc:
        abort(400, description=transport_error(exc))
    with _lock:
        _accounts[scope] = box
    return {"address": sender}


def business_day(stamp):
    return (stamp + 28_800_000) // DAY


def verified_lines(con, scope, data, manufacturer_id):
    if not manufacturer_id:
        raise Invalid("请先为每个缺货型号指定供应商。")
    project, inquiry, job = data.get("project"), data.get("inquiry"), data.get("job")
    if not all(isinstance(v, str) for v in (project, inquiry, job)) or not con.execute("""
        SELECT 1 FROM checks c JOIN assignments a ON a.scope=c.scope AND a.inquiry=c.inquiry AND a.project=c.project
        WHERE c.scope=? AND c.project=? AND c.inquiry=? AND c.id=?""", (scope,project,inquiry,job)).fetchone():
        abort(409, description="请在所属项目的订单中重新核验库存。")
    check = store.check_snapshot(con, scope, job)
    if check["done"] != check["total"]:
        abort(409, description="请等待本次库存核验完成。")
    requested = data.get("lines")
    if not isinstance(requested, list) or not 1 <= len(requested) <= len(check["rows"]):
        raise Invalid("请勾选本次需要询货的型号。")
    rows = {r["product"]:r for r in check["rows"]}
    checked = []
    for line in requested:
        if not isinstance(line, dict) or not isinstance(line.get("product"), str):
            raise Invalid("请重新勾选询货型号。")
        sku = line["product"]
        row = rows.pop(sku, None)
        if not row or row["status"] not in ("short","out") or business_day(row["checked"]) != business_day(store.timestamp()):
            abort(409, description="所选型号或核验日期已变更，请重新核验库存。")
        stock = con.execute("""SELECT i.qty,m.id AS supplier FROM inventory i
            LEFT JOIN product_manufacturers p ON p.scope=i.scope AND p.product=i.product
            LEFT JOIN manufacturers m ON m.scope=p.scope AND m.id=p.manufacturer
            WHERE i.scope=? AND i.product=?""", (scope,sku)).fetchone()
        if not stock or stock["qty"] != row["onHand"] or line.get("onHand") != row["onHand"] or line.get("needed") != row["qty"]:
            abort(409, description="订单缺口已变更，请重新核验库存。")
        if stock["supplier"] != manufacturer_id:
            abort(409, description=f"{sku} 的供应商归属与本草稿不符，请核对后按供应商分别询货。")
        checked.append({"product":sku,"needed":row["qty"],"onHand":row["onHand"]})
    return checked


def finish(con, scope, mid, delivery):
    delivery["sentAt"] = store.timestamp()
    con.execute("UPDATE supplier_deliveries SET state='sent',payload=? WHERE scope=? AND id=?", (store.dump(delivery),scope,mid))
    models = ", ".join(l["product"]+" × "+str(l["needed"]-l["onHand"]) for l in delivery["lines"])
    store.event(con,scope,delivery["inquiry"],"supplierSent",models,delivery["to"]+" · "+delivery["subject"],delivery["from"])
    if delivery.get("manufacturer"):
        key = [delivery["manufacturer"]["id"], sorted(line["product"] for line in delivery["lines"])]
        store.clear_sent_draft(con, scope, "supplier", delivery["inquiry"], key)
    return delivery


def send(scope, data):
    local_only()
    box = sending_account(scope,data.get("from"))
    to = address(data.get("to"))
    subject, body = data.get("subject"), data.get("body")
    if not isinstance(subject,str) or not subject.strip() or len(subject)>200 or any(c in subject for c in "\r\n\0"):
        raise Invalid("请填写单行邮件主题，最多 200 个字符。")
    if not isinstance(body,str) or not body.strip() or len(body)>60000:
        raise Invalid("请填写邮件正文，最多 60000 个字符。")
    manufacturer_id = data.get("manufacturer") or ""
    if not isinstance(manufacturer_id,str):
        raise Invalid("请重新选择厂家。")
    mid = make_msgid(domain=box.address.rsplit("@",1)[1])
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = box.address, to, subject
    message["Date"], message["Message-ID"] = formatdate(localtime=False), mid
    message.set_content(body)
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        lines = verified_lines(con,scope,data,manufacturer_id)
        project, inquiry = data["project"], data["inquiry"]
        delivery = {"project":project,"inquiry":inquiry,"from":box.address,"to":to,"subject":subject,"body":body,
                    "lines":lines,"replies":[],"messageId":mid,"delivery":"smtp"}
        m = con.execute("SELECT id,name FROM manufacturers WHERE scope=? AND id=?", (scope,manufacturer_id)).fetchone()
        delivery["manufacturer"] = dict(m)
        stamp = store.timestamp()
        day = business_day(stamp)
        selected = {l["product"] for l in lines}
        for row in con.execute("""SELECT state,payload FROM supplier_deliveries WHERE scope=? AND
                (manufacturer=? OR (manufacturer='' AND project=? AND inquiry=?))""",(scope,manufacturer_id,project,inquiry)):
            old = json.loads(row["payload"])
            if selected.isdisjoint(l["product"] for l in old["lines"]):
                continue
            if row["state"] == "sent" and all(old.get(k) == delivery.get(k) for k in ("project","inquiry","from","to","subject","body","lines","manufacturer")):
                return old
            if row["state"] == "sent":
                abort(409, description="所选型号已向该供应商询货，请刷新并查看已有回信。")
            abort(409, description="这封询货正在发送或等待核实服务器回执，请查看发送状态。")
        check_demo_send_rate(con, scope, stamp)
        con.execute("INSERT INTO supplier_deliveries VALUES(?,?,?,?,?,?,?,?,?)",
                    (scope,mid,day,manufacturer_id,project,inquiry,stamp,"sending",store.dump(delivery)))
    transferring = False
    try:
        with connection(box) as client:
            transferring = True
            client.send_message(message)
    except (OSError, smtplib.SMTPException, UnicodeError, ValueError) as exc:
        uncertain = transferring and isinstance(exc, (smtplib.SMTPServerDisconnected, TimeoutError, ConnectionError, OSError)) and not isinstance(exc, smtplib.SMTPResponseException)
        if isinstance(exc, (smtplib.SMTPNotSupportedError, smtplib.SMTPRecipientsRefused)):
            uncertain = False
        with store.db() as con:
            if uncertain:
                con.execute("UPDATE supplier_deliveries SET state='uncertain' WHERE scope=? AND id=?", (scope,mid))
            else:
                con.execute("DELETE FROM supplier_deliveries WHERE scope=? AND id=?", (scope,mid))
        abort(502, description="发送过程中连接中断，请核实公司邮箱投递记录，再确认结果。" if uncertain else transport_error(exc))
    with store.db() as con:
        return finish(con,scope,mid,delivery)


def resolve(scope, data):
    local_only()
    mid, accepted = data.get("id"), data.get("accepted")
    if not isinstance(mid,str) or type(accepted) is not bool:
        raise Invalid("请确认邮件服务器的实际投递结果。")
    with store.db() as con:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute("SELECT * FROM supplier_deliveries WHERE scope=? AND id=?", (scope,mid)).fetchone()
        if not row or row["state"] == "sent" or (row["state"] == "sending" and row["started"] > store.timestamp()-300000):
            abort(409,description="发送状态已更新，请刷新后查看。")
        if accepted:
            finish(con,scope,mid,json.loads(row["payload"]))
        else:
            con.execute("DELETE FROM supplier_deliveries WHERE scope=? AND id=?", (scope,mid))
    return {"ok":True}
