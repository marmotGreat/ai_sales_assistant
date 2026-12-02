"""Settings shared by the private deployment and its mailbox worker."""
import hmac
import os
import re
from pathlib import Path

from flask import Response, abort, g, has_request_context, redirect, request, url_for


def private_mode():
    return os.environ.get("QUOTE_PRIVATE_MODE") == "1"


def live_workspace():
    return private_mode() and not (has_request_context() and g.get("sample_viewer", False))


def publishes_demo_mailbox():
    from mail_providers import ZOHO_CN, active_provider
    address = os.environ.get("QUOTE_PUBLIC_DEMO_MAILBOX", "").strip().casefold()
    provider = active_provider()
    return bool(private_mode() and address and provider == ZOHO_CN and provider.address.casefold() == address)


def shared_demo_view():
    return has_request_context() and g.get("sample_viewer", False) and publishes_demo_mailbox()


def secret(name):
    path = os.environ.get(name + "_FILE")
    if path:
        return Path(path).read_text(encoding="utf-8-sig").strip()
    return os.environ.get(name, "").strip()


def operator_login():
    if request.method in ("GET", "HEAD") and request.endpoint == "frontend":
        filename = (request.view_args or {}).get("filename", "")
        if (filename.rstrip("/") == "product-tour" or filename in ("nineclaw-logo.webp","media/sales-demo.mp4","media/sales-demo.jpg")
                or (filename.startswith("_next/static/") and ".." not in filename.split("/") and "\\" not in filename)):
            return None
        if re.fullmatch(r"media/scenario-[1-5]/(?:[a-z0-9-]+\.mp4|poster\.jpg|(?:en|es|zh-CN|zh-TW)\.vtt)", filename):
            return None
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
    if role in ("viewer", "sample"):
        g.sample_viewer = role == "sample"
        if request.endpoint == "frontend" and request.method in ("GET", "HEAD"):
            return None
        if shared_demo_view() and request.endpoint in ("session_info", "mail_examples", "preview_mail_intent"):
            return None
        if request.endpoint == "ui_demo.design_scenario":
            action = request.args.get("action")
            if shared_demo_view():
                writes = {None, "project", "assign", "import", "parse", "room-order", "recognized",
                          "correct-result", "review-fields", "apply-answer", "evidence", "stock", "check",
                          "assign-manufacturer", "link-message", "desk-records", "sync-inbox", "draft-supplier",
                          "read-supplier-eml", "receive-eml", "quote-file", "submit-email",
                          "ask-customer", "record-outgoing", "send-supplier", "approve-email", "discard-email",
                          "resolve-customer-send", "resolve-supplier-send"}
                if request.method == "GET" or (request.method == "POST" and action in writes):
                    return None
                abort(403, description="This action is unavailable in this workspace.")
            reads = {None, "workspace", "desk-records", "metrics", "shortages", "check",
                     "conversation", "unlinked", "mailbox-messages", "mailbox-message"}
            if request.method == "GET" and action in reads:
                return None
            if request.method == "POST" and action is None:
                return None  # Open the current workspace session.
            if request.method == "POST" and action == "quote-file":
                return None  # Download or preview a quotation.
        abort(403, description="This action is unavailable in this preview.")
    if request.method in ("GET", "HEAD") and request.path in ("/", "/index.html", "/concepts", "/concepts/"):
        target = request.full_path.rstrip("?")
        return redirect(url_for("workspace_login.sign_in", operator=False, next=target) if target.startswith("/concepts") else url_for("workspace_login.sign_in", operator=False))
    return Response("Sign in to the workspace.", 401, {"Cache-Control": "no-store"})
