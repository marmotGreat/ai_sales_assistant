"""Settings shared by the private deployment and its mailbox worker."""
import hmac
import os
from pathlib import Path

from flask import Response, abort, redirect, request, url_for


def private_mode():
    return os.environ.get("QUOTE_PRIVATE_MODE") == "1"


def secret(name):
    path = os.environ.get(name + "_FILE")
    if path:
        return Path(path).read_text(encoding="utf-8-sig").strip()
    return os.environ.get(name, "").strip()


def operator_login():
    password = secret("QUOTE_OPERATOR_PASSWORD")
    if not password:
        abort(503, description="请配置工作台登录密码。")
    from workspace_login import has_session
    if has_session(password):
        return None
    auth = request.authorization
    username = os.environ.get("QUOTE_OPERATOR_USER", "sales")
    if (auth and auth.type.lower() == "basic"
            and hmac.compare_digest((auth.username or "").encode(), username.encode())
            and hmac.compare_digest((auth.password or "").encode(), password.encode())):
        return None
    if request.method in ("GET", "HEAD") and request.path in ("/", "/index.html", "/concepts", "/concepts/"):
        target = request.full_path.rstrip("?")
        return redirect(url_for("workspace_login.sign_in", next=target) if target.startswith("/concepts") else url_for("workspace_login.sign_in"))
    return Response("Sign in to the workspace.", 401, {"Cache-Control": "no-store"})
