"""DeepSeek's JSON chat endpoint. Credentials stay on the server."""
import json
import os
from urllib import error, request

from live_config import secret

VERSION = "DeepSeek-V4.1-Flash-1017"
BASE_URL = "https://api.deepseek.com"


class ModelError(Exception):
    pass


def configured():
    return bool(secret("QUOTE_DEEPSEEK_API_KEY"))


def json_chat(instructions, data, max_tokens=1000):
    key = secret("QUOTE_DEEPSEEK_API_KEY")
    if not key:
        raise ModelError("尚未配置 DeepSeek API 密钥。")
    model = os.environ.get("QUOTE_DEEPSEEK_MODEL", VERSION)
    payload = {"model": "deepseek-flash" if model == VERSION else model,
               "messages": [{"role": "system", "content": instructions},
                            {"role": "user", "content": json.dumps(data, ensure_ascii=False)}],
               "thinking": {"type": "disabled"}, "response_format": {"type": "json_object"},
               "stream": False, "max_tokens": max_tokens}
    req = request.Request(BASE_URL + "/chat/completions", data=json.dumps(payload).encode(),
                          headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        with request.urlopen(req, timeout=30) as response:
            result = json.loads(response.read(256_000))["choices"][0]
        if result.get("finish_reason") != "stop":
            raise ModelError("DeepSeek 未返回完整结果，请重试。")
        content = json.loads(result["message"]["content"])
        if not isinstance(content, dict):
            raise ValueError
        return content
    except error.HTTPError as exc:
        reasons = {401: "密钥无效", 402: "余额不足", 403: "账号无调用权限", 429: "请求过于频繁"}
        raise ModelError(f"DeepSeek 调用失败（{reasons.get(exc.code, 'HTTP ' + str(exc.code))}）。") from None
    except (error.URLError, OSError, ValueError, TypeError, KeyError, IndexError, AttributeError):
        raise ModelError("DeepSeek 连接或返回数据异常，请重试。") from None
