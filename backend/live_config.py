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
    from workspace_login import session_role
    role = session_role(password)
    if role == 'operator':
        return None
    auth = request.authorization
    username = os.environ.get("QUOTE_OPERATOR_USER", "sales")
    if (auth and auth.type.lower() == "basic"
            and hmac.compare_digest((auth.username or "").encode(), username.encode())
            and hmac.compare_digest((auth.password or "").encode(), password.encode())):
        return None
    if role == "viewer":
        if request.endpoint == "frontend" and request.method in ("GET", "HEAD"):
            return None
        if request.endpoint == "ui_demo.design_scenario":
            action = request.args.get("action")
            reads = {None, "workspace", "desk-records", "metrics", "shortages", "check",
                     "conversation", "unlinked", "mailbox-messages", "mailbox-message"}
            if request.method == "GET" and action in reads:
                return None
            if request.method == "POST" and action is None:
                return None  # Open the current workspace session.
            if request.method == "POST" and action == "quote-file":
                return None  # Download or preview a quotation.
        abort(403, description="演示账号仅支持查看。 / This demo account has view-only access.")
    if request.method in ("GET", "HEAD") and request.path in ("/", "/index.html", "/concepts", "/concepts/"):
        target = request.full_path.rstrip("?")
        return redirect(url_for("workspace_login.sign_in", operator=False, next=target) if target.startswith("/concepts") else url_for("workspace_login.sign_in", operator=False))
    return Response("Sign in to the workspace.", 401, {"Cache-Control": "no-store"})
