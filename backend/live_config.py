"""Settings shared by the private deployment and its mailbox worker."""
import hmac
import os
from pathlib import Path

from flask import Response, abort, request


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
    auth = request.authorization
    username = os.environ.get("QUOTE_OPERATOR_USER", "sales")
    if (auth and auth.type.lower() == "basic"
            and hmac.compare_digest((auth.username or "").encode(), username.encode())
            and hmac.compare_digest((auth.password or "").encode(), password.encode())):
        return None
    return Response("请登录报价工作台。", 401, {"WWW-Authenticate": 'Basic realm="Sales workspace", charset="UTF-8"',
                                         "Cache-Control": "no-store"})
