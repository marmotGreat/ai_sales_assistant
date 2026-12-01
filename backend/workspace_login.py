"""Browser sign-in for public previews and the private sales workspace."""
import hashlib
import hmac
import secrets
import time

from flask import Blueprint, abort, make_response, redirect, render_template, request, send_from_directory, url_for
from itsdangerous import BadData, URLSafeTimedSerializer

import live_config
from mail_providers import NETEASE, active_provider

login = Blueprint("workspace_login", __name__, template_folder="templates")
ACCOUNT = "demo@rematlanta.com"
COOKIE = "__Host-rem_workspace"
LIFETIME = 8 * 60 * 60
DEFAULT_TARGET = "/concepts/?view=queue&lang=en"
TICKET_LIFETIME = 300


def session_signer(password):
    return URLSafeTimedSerializer(password, salt="rem-workspace-browser-v1")


def session_role(password):
    value = request.cookies.get(COOKIE)
    if value:
        try:
            identity = session_signer(password).loads(value, max_age=LIFETIME)
            if identity == ACCOUNT:
                return "operator"
            if identity == "public-viewer" and active_provider() == NETEASE:
                return "viewer"
            if identity == "sample-viewer" and active_provider() != NETEASE:
                return "sample"
        except BadData:
            pass
    return None


def destination(value):
    # Only the workspace can be a post-login destination.
    if value and value.partition("?")[0] in ("/concepts", "/concepts/") and not any(ord(c) < 32 or c == "\\" for c in value):
        return value
    return DEFAULT_TARGET


@login.cli.command("ticket")
def issue_ticket():
    """Issue a single-use operator sign-in ticket from the server console."""
    from server import db
    ticket = secrets.token_urlsafe(32)
    now = int(time.time())
    with db() as con:
        con.execute("DELETE FROM operator_login_tickets WHERE expires<=?", (now,))
        con.execute("INSERT INTO operator_login_tickets(digest,expires) VALUES(?,?)",
                    (hashlib.sha256(ticket.encode()).hexdigest(), now + TICKET_LIFETIME))
    print(ticket)


def redeem_ticket(ticket):
    if len(ticket) != 43 or not ticket.isascii():
        return False
    from server import db
    with db() as con:
        return con.execute("DELETE FROM operator_login_tickets WHERE digest=? AND expires>?",
                           (hashlib.sha256(ticket.encode()).hexdigest(), int(time.time()))).rowcount == 1


def check_origin():
    origin = request.headers.get("Origin")
    if origin and origin != request.host_url.rstrip("/"):
        abort(403)


@login.route("/operator-login", methods=["GET", "POST"], defaults={"operator": True})
@login.route("/login", methods=["GET", "POST"], defaults={"operator": False})
def sign_in(operator):
    password = live_config.secret("QUOTE_OPERATOR_PASSWORD")
    target = destination(request.values.get("next", ""))
    samples = active_provider() != NETEASE
    error = False
    if request.method == "POST":
        check_origin()
        if not password:
            abort(503)
        if request.form.get("account") == ACCOUNT and (not operator or redeem_ticket(request.form.get("ticket", ""))
                or hmac.compare_digest(request.form.get("password", "").encode(), password.encode())):
            viewer = "sample-viewer" if samples else "public-viewer"
            response = redirect(target, 303)
            response.set_cookie(COOKIE, session_signer(password).dumps(ACCOUNT if operator else viewer), max_age=LIFETIME,
                                secure=True, httponly=True, samesite="Lax", path="/")
            response.headers["Cache-Control"] = "no-store"
            response.headers["Referrer-Policy"] = "same-origin"
            return response
        error = True
    response = make_response(render_template("workspace_login.html", account=ACCOUNT, target=target,
                                             error=error, samples=samples, operator=operator,
                                             published=live_config.publishes_demo_mailbox()), 401 if error else 200)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "DENY"
    # Browsers need the same-origin policy to retain Origin on this form POST.
    response.headers["Referrer-Policy"] = "same-origin"
    return response


@login.get("/login/restaurant.webp")
def photograph():
    return send_from_directory(login.root_path + "/templates", "restaurant.webp", max_age=86400)


@login.post("/logout")
def sign_out():
    check_origin()
    response = redirect(url_for("workspace_login.sign_in", operator=False), 303)
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="Lax", path="/")
    response.headers["Cache-Control"] = "no-store"
    return response
