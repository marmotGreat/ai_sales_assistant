"""Browser sign-in for the private demonstration workspace."""
import hmac
from urllib.parse import parse_qs, urlsplit

from flask import Blueprint, abort, make_response, redirect, render_template, request, send_from_directory, url_for
from itsdangerous import BadData, URLSafeTimedSerializer

import live_config

login = Blueprint("workspace_login", __name__, template_folder="templates")
ACCOUNT = "demo@rematlanta.com"
COOKIE = "__Host-rem_workspace"
LIFETIME = 8 * 60 * 60


def session_signer(password):
    return URLSafeTimedSerializer(password, salt="rem-workspace-browser-v1")


def session_role(password):
    value = request.cookies.get(COOKIE)
    if value:
        try:
            identity = session_signer(password).loads(value, max_age=LIFETIME)
            if identity == ACCOUNT:
                return "operator"
            if identity == "public-viewer":
                return "viewer"
        except BadData:
            pass
    return None


def destination(value):
    # Only the workspace can be a post-login destination.
    if value and value.partition("?")[0] in ("/concepts", "/concepts/") and not any(ord(c) < 32 or c == "\\" for c in value):
        return value
    return "/concepts/?view=queue&lang=zh-CN"


def check_origin():
    origin = request.headers.get("Origin")
    if origin and origin != request.host_url.rstrip("/"):
        abort(403)


@login.route("/operator-login", methods=["GET", "POST"], defaults={"operator": True})
@login.route("/login", methods=["GET", "POST"], defaults={"operator": False})
def sign_in(operator):
    password = live_config.secret("QUOTE_OPERATOR_PASSWORD")
    requested = request.values.get("next", "")
    preferred = request.accept_languages.best_match(["zh-CN","zh","en"], default="zh-CN")
    query = parse_qs(urlsplit(destination(requested)).query) if requested else {}
    language = request.values.get("lang") or query.get("lang", [preferred])[0]
    english = language == "en"
    target = destination(requested) if requested else "/concepts/?view=queue&lang=" + ("en" if english else "zh-CN")
    error = False
    if request.method == "POST":
        check_origin()
        if not password:
            abort(503)
        if request.form.get("account") == ACCOUNT and (not operator or hmac.compare_digest(
            request.form.get("password", "").encode(), password.encode()
        )):
            response = redirect(target, 303)
            response.set_cookie(COOKIE, session_signer(password).dumps(ACCOUNT if operator else "public-viewer"), max_age=LIFETIME,
                                secure=True, httponly=True, samesite="Lax", path="/")
            return response
        error = True
    response = make_response(render_template("workspace_login.html", account=ACCOUNT, target=target, error=error, en=english, operator=operator), 401 if error else 200)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@login.get("/login/restaurant.webp")
def photograph():
    return send_from_directory(login.root_path + "/templates", "restaurant.webp", max_age=86400)


@login.post("/logout")
def sign_out():
    check_origin()
    response = redirect(url_for("workspace_login.sign_in", operator=False), 303)
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="Lax", path="/")
    return response
