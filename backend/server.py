"""Local equipment quoting service. Start with python backend/server.py."""

import argparse
from contextlib import closing
from datetime import date, datetime, timezone
import hashlib
import json
import os
from pathlib import Path
from product_catalog import listing
import secrets
import sqlite3
import time
from urllib.parse import urlsplit
from uuid import uuid4
from flask import Flask, abort, g, jsonify, redirect, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash
import mail_intent
import deepseek_client
import live_config
import workspace_login
from ui_demo import demo as design_demo
from business import (
    DATA,
    POLICY,
    PRODUCTS,
    Invalid,
    calculate,
    empty_draft,
    ident,
    integer,
    obj,
    parse_request,
    search,
    short,
    validate_draft,
)

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, login TEXT UNIQUE NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS operator_login_tickets(digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS drafts(owner INTEGER PRIMARY KEY REFERENCES users(id), version INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS layouts(id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), nonce TEXT NOT NULL, name TEXT NOT NULL, draft TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(owner,nonce));
CREATE TABLE IF NOT EXISTS inventory(product TEXT PRIMARY KEY, on_hand INTEGER, eta TEXT, version INTEGER NOT NULL, editor INTEGER NOT NULL REFERENCES users(id), changed TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS layouts_owner ON layouts(owner, created);
CREATE INDEX IF NOT EXISTS quotes_owner ON quotes(owner, created);
"""
BASE = Path(__file__).resolve().parent
DIST = BASE.parent / "frontend" / "out"
COOKIE = "equipment_session"


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def body():
    return obj(request.get_json(silent=True))


def db():
    if "db" not in g:
        con = sqlite3.connect(app.config["DBPATH"], timeout=8)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA foreign_keys=ON")
        g.db = con
    return g.db


app = Flask(__name__, static_folder=None)
app.register_blueprint(design_demo)
app.register_blueprint(workspace_login.login)
app.config.update(
    DBPATH=os.environ.get("QUOTE_DB", str(DATA / "quotes.sqlite3")),
    MAX_CONTENT_LENGTH=750_000,
)


def init_db():
    path = Path(app.config["DBPATH"])
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as con:
        con.execute("PRAGMA journal_mode=WAL")
        con.executescript(SCHEMA)


@app.teardown_appcontext
def disconnect(_exc):
    con = g.pop("db", None)
    if con is not None:
        con.close()


@app.before_request
def authorize():
    if request.path == "/healthz" or request.blueprint == "workspace_login" or request.endpoint == "public_product_tour":
        return
    if live_config.private_mode():
        denied = live_config.operator_login()
        if denied is not None:return denied
    if not request.path.startswith("/api/"):
        return
    if request.path == "/api/ui-demo" and request.args.get("action") in ("import","receive-eml"):
        request.max_content_length = 24_000_000
    if request.path == "/api/ui-demo" and request.args.get("action") == "desk-records":
        request.max_content_length = 8_000_000
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("Origin")
        if origin and urlsplit(origin).netloc != request.host:
            abort(403, description="来源不匹配。")
        if not request.is_json:
            abort(415, description="请提交 JSON。")
    token = request.cookies.get(COOKIE, "")
    g.user = (
        db()
        .execute(
            "SELECT u.id,u.name FROM users u JOIN sessions s ON u.id=s.owner WHERE token=? AND expires>?",
            (digest(token), int(time.time())),
        )
        .fetchone()
        if token
        else None
    )
    if not g.user and not (live_config.private_mode() and request.path == "/api/mail-pilot/preview") and request.path not in (
        "/api/session",
        "/api/register",
        "/api/login",
        "/api/mail-pilot/examples",
        "/api/ui-demo",
    ):
        abort(401, description="请先登录。")


@app.after_request
def headers(resp):
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    elif live_config.private_mode() and request.endpoint == "frontend" and resp.mimetype == "text/html":
        resp.headers["Cache-Control"] = "private, no-store"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@app.errorhandler(Invalid)
def invalid(exc):
    return jsonify(error=str(exc)), 400


@app.errorhandler(deepseek_client.ModelError)
def model_error(exc):
    return jsonify(error=str(exc)), 503


@app.get("/healthz")
def health():
    db().execute("SELECT 1")
    return jsonify(status="ok")


@app.errorhandler(HTTPException)
def http_error(exc):
    return jsonify(error=exc.description), exc.code


@app.get("/api/session")
def session_info():
    return jsonify(user=dict(g.user) if g.user else None)


def login_response(uid, name):
    token = secrets.token_urlsafe(32)
    lifespan = 7 * 86400
    expire = int(time.time()) + lifespan
    previous = request.cookies.get(COOKIE, "")
    if previous:
        db().execute("DELETE FROM sessions WHERE token=?", (digest(previous),))
    db().execute("DELETE FROM sessions WHERE expires<?", (int(time.time()),))
    db().execute("INSERT INTO sessions VALUES(?,?,?)", (digest(token), uid, expire))
    db().commit()
    res = jsonify(user={"id": uid, "name": name})
    res.set_cookie(
        COOKIE,
        token,
        max_age=lifespan,
        httponly=True,
        samesite="Lax",
        secure=request.is_secure,
        path="/",
    )
    return res


@app.post("/api/register")
def register():
    b = body()
    name = short(b.get("name", ""), 64)
    password = b.get("password")
    if len(name) < 2 or not isinstance(password, str) or not 8 <= len(password) <= 200:
        raise Invalid("用户名至少 2 个字符，密码需为 8–200 个字符。")
    hashed = generate_password_hash(password, method="scrypt")
    try:
        uid = (
            db()
            .execute(
                "INSERT INTO users(name,login,hash) VALUES(?,?,?)",
                (name, name.casefold(), hashed),
            )
            .lastrowid
        )
    except sqlite3.IntegrityError:
        abort(409, description="用户名已存在。")
    return login_response(uid, name)


@app.post("/api/login")
def login():
    b = body()
    name = short(b.get("name", ""), 64)
    password = b.get("password")
    row = (
        db().execute("SELECT * FROM users WHERE login=?", (name.casefold(),)).fetchone()
    )
    if (
        not row
        or not isinstance(password, str)
        or len(password) > 200
        or not check_password_hash(row["hash"], password)
    ):
        abort(401, description="用户名或密码不匹配。")
    return login_response(row["id"], row["name"])


@app.post("/api/logout")
def logout():
    db().execute(
        "DELETE FROM sessions WHERE token=?", (digest(request.cookies.get(COOKIE, "")),)
    )
    db().commit()
    res = jsonify(ok=True)
    res.delete_cookie(COOKIE, path="/")
    return res


@app.get("/api/catalog")
def catalog():
    query = request.args.get("q", "").strip()
    return jsonify(products=listing(search(query)[:100] if query else PRODUCTS), policy=POLICY)


@app.post("/api/parse")
def parse():
    b = body()
    return jsonify(parse_request(b.get("text"), b.get("mode") == "email"))


@app.get("/api/mail-pilot/examples")
def mail_examples():
    return jsonify(examples=mail_intent.public_examples(), gptReady=mail_intent.gpt_ready(),
                   deepseekReady=not deepseek_client.using_gpt() and deepseek_client.configured(),
                   privateWorkspace=live_config.private_mode())


@app.post("/api/mail-pilot/preview")
def preview_mail_intent():
    try:
        return jsonify(mail_intent.preview(body()))
    except mail_intent.ModelUnavailable:
        abort(503, description="GPT 服务暂不可用，请检查后台模型配置或稍后重试。")


def stocks():
    return {
        r["product"]: {
            "onHand": r["on_hand"],
            "eta": r["eta"],
            "version": r["version"],
            "editor": r["name"],
            "changed": r["changed"],
        }
        for r in db().execute(
            "SELECT i.*,u.name FROM inventory i JOIN users u ON i.editor=u.id"
        )
    }


@app.get("/api/inventory")
def inventory():
    return jsonify(inventory=stocks())


@app.put("/api/inventory/<path:key>")
def edit_stock(key):
    key = ident(key)
    b = body()
    qty = b.get("onHand")
    if qty is not None:
        qty = integer(qty, "现有库存", 0, 10000000)
    eta = b.get("eta") or None
    if eta is not None:
        try:
            eta = date.fromisoformat(short(eta, 10)).isoformat()
        except ValueError:
            raise Invalid("请填写有效到货日期。") from None
    expected = integer(b.get("version", 0), "库存版本", 0, 2**31 - 1)
    con = db()
    con.execute("BEGIN IMMEDIATE")
    current = con.execute(
        "SELECT version FROM inventory WHERE product=?", (key,)
    ).fetchone()
    if (current["version"] if current else 0) != expected:
        abort(409, description="库存已由同事更新，请刷新后再保存。")
    changed = now()
    version = expected + 1
    con.execute(
        "INSERT INTO inventory VALUES(?,?,?,?,?,?) ON CONFLICT(product) DO UPDATE SET on_hand=excluded.on_hand,eta=excluded.eta,version=excluded.version,editor=excluded.editor,changed=excluded.changed",
        (key, qty, eta, version, g.user["id"], changed),
    )
    con.commit()
    return jsonify(
        onHand=qty, eta=eta, version=version, editor=g.user["name"], changed=changed
    )


@app.route("/api/draft", methods=["GET", "PUT"])
def draft():
    owner = g.user["id"]
    con = db()
    if request.method == "GET":
        r = con.execute(
            "SELECT version,data FROM drafts WHERE owner=?", (owner,)
        ).fetchone()
        return jsonify(
            version=r["version"] if r else 0,
            draft=json.loads(r["data"]) if r else empty_draft(),
        )
    b = body()
    value = validate_draft(b.get("draft"))
    expected = integer(b.get("version"), "版本", 0, 2**31 - 1)
    con.execute("BEGIN IMMEDIATE")
    r = con.execute("SELECT version FROM drafts WHERE owner=?", (owner,)).fetchone()
    if (r["version"] if r else 0) != expected:
        abort(409, description="另一个窗口已经保存了草稿，请刷新恢复最新版本。")
    con.execute(
        "INSERT INTO drafts VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET version=excluded.version,data=excluded.data",
        (owner, expected + 1, encode(value)),
    )
    con.commit()
    return jsonify(version=expected + 1)


@app.route("/api/layouts", methods=["GET", "POST"])
def layouts():
    con = db()
    owner = g.user["id"]
    if request.method == "GET":
        return jsonify(
            layouts=[
                {
                    "id": r["id"],
                    "name": r["name"],
                    "created": r["created"],
                    "draft": json.loads(r["data"]),
                }
                for r in con.execute(
                    "SELECT * FROM layouts WHERE owner=? ORDER BY created DESC",
                    (owner,),
                )
            ]
        )
    b = body()
    value = validate_draft(b.get("draft"))
    name = short(b.get("name", ""), 100)
    if not name:
        raise Invalid("请填写布局名称。")
    uid = uuid4().hex
    created = now()
    con.execute(
        "INSERT INTO layouts VALUES(?,?,?,?,?)",
        (uid, owner, name, encode(value), created),
    )
    con.commit()
    return jsonify(id=uid, name=name, created=created), 201


@app.delete("/api/layouts/<key>")
def delete_layout(key):
    con = db()
    c = con.execute("DELETE FROM layouts WHERE id=? AND owner=?", (key, g.user["id"]))
    if not c.rowcount:
        abort(404)
    con.commit()
    return jsonify(ok=True)


@app.post("/api/quote-preview")
def preview():
    return jsonify(calculate(validate_draft(body().get("draft")), stocks()))


def quote_record(r):
    return dict(
        id=r["id"],
        name=r["name"],
        created=r["created"],
        draft=json.loads(r["draft"]),
        quote=json.loads(r["data"]),
    )


@app.route("/api/quotes", methods=["GET", "POST"])
def quotes():
    owner = g.user["id"]
    con = db()
    if request.method == "GET":
        return jsonify(
            quotes=[
                {
                    "id": r["id"],
                    "name": r["name"],
                    "created": r["created"],
                    "totalCents": json.loads(r["data"])["totalCents"],
                }
                for r in con.execute(
                    "SELECT id,name,created,data FROM quotes WHERE owner=? ORDER BY created DESC",
                    (owner,),
                )
            ]
        )
    b = body()
    d = validate_draft(b.get("draft"))
    nonce = short(b.get("requestId", ""), 80)
    if not nonce:
        raise Invalid("缺少报价保存编号。")
    con.execute("BEGIN IMMEDIATE")
    old = con.execute(
        "SELECT * FROM quotes WHERE owner=? AND nonce=?", (owner, nonce)
    ).fetchone()
    if old:
        if json.loads(old["draft"]) != d:
            abort(409, description="这次保存编号已用于另一份报价。")
        return jsonify(quote_record(old))
    q = calculate(d, stocks())
    if not q["lines"]:
        raise Invalid("请先添加设备。")
    key = "Q-" + date.today().strftime("%y%m%d") + "-" + uuid4().hex[:12].upper()
    created = now()
    name = d["project"] or key
    con.execute(
        "INSERT INTO quotes VALUES(?,?,?,?,?,?,?)",
        (key, owner, nonce, name, encode(d), encode(q), created),
    )
    con.commit()
    return jsonify(id=key, name=name, created=created, draft=d, quote=q), 201


@app.get("/api/quotes/<key>")
def get_quote(key):
    r = (
        db()
        .execute("SELECT * FROM quotes WHERE id=? AND owner=?", (key, g.user["id"]))
        .fetchone()
    )
    if not r:
        abort(404)
    return jsonify(quote_record(r))


@app.get("/concepts/demo", strict_slashes=False)
def public_product_tour():
    return send_from_directory(DIST / "product-tour", "index.html")


@app.route("/", defaults={"filename": "index.html"})
@app.route("/<path:filename>")
def frontend(filename):
    if filename=="index.html" and live_config.private_mode():
        return redirect(workspace_login.DEFAULT_TARGET)
    if filename.startswith("api/"):
        abort(404)
    if not (DIST / "index.html").is_file():
        return "请在 frontend 目录运行 npm install 和 npm run build。", 503
    if filename.rstrip("/") in ("concepts", "product-tour"):
        filename = filename.rstrip("/")+"/index.html"
    return send_from_directory(DIST, filename)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8126)
    args = p.parse_args()
    init_db()
    app.run(host=args.host, port=args.port, threaded=True)
