"""Server-side JSON model calls for the sales workspace."""
import json
import os
from urllib import error, request
from urllib.parse import urlsplit

from live_config import secret

VERSION = "DeepSeek-V4.1-Flash-1017"
BASE_URL = "https://api.deepseek.com"


class ModelError(Exception):
    pass


def configured():
    if using_gpt():
        return gpt_ready()
    return bool(secret("QUOTE_DEEPSEEK_API_KEY"))


def using_gpt():
    return os.environ.get("QUOTE_AI_PROVIDER", "deepseek") == "gpt"


def engine_name():
    return os.environ.get("QUOTE_GPT_MODEL", "gpt") if using_gpt() else "deepseek"


def gpt_ready():
    return bool(os.environ.get("QUOTE_GPT_MODEL") and secret("QUOTE_GPT_API_KEY"))


def gpt_json(instructions, data, *, text_format=None, max_tokens=None):
    base = os.environ.get("QUOTE_GPT_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    if not gpt_ready() or urlsplit(base).scheme != "https":
        raise ModelError("请检查 GPT 模型、密钥和 HTTPS 接口配置。")
    input_text = json.dumps(data, ensure_ascii=False)
    if text_format is None:
        # JSON mode requires an explicit mention in an input message, even with JSON instructions.
        input_text = "Input data (JSON):\n" + input_text
    payload = {"model": os.environ["QUOTE_GPT_MODEL"], "store": False,
               "instructions": instructions, "input": input_text,
               "text": {"format": text_format or {"type": "json_object"}}}
    if max_tokens is not None:
        payload["max_output_tokens"] = max_tokens
    req = request.Request(base + "/responses", data=json.dumps(payload).encode(),
                          headers={"Content-Type": "application/json", "User-Agent": "LX-Quotation/1"})
    req.add_unredirected_header("Authorization", "Bearer " + secret("QUOTE_GPT_API_KEY"))
    try:
        with request.urlopen(req, timeout=60) as response:
            result = json.load(response)
        if result.get("status") != "completed":
            raise ModelError("GPT 未返回完整结果，请重试。")
        text = "".join(part["text"] for item in result["output"] if item.get("type") == "message"
                       for part in item.get("content", []) if part.get("type") == "output_text")
        content = json.loads(text)
        if not isinstance(content, dict):
            raise ValueError
        return content
    except error.HTTPError as exc:
        raise ModelError(f"GPT 调用失败（HTTP {exc.code}）。") from None
    except (error.URLError, OSError, ValueError, TypeError, KeyError, AttributeError):
        raise ModelError("GPT 连接或返回数据异常，请重试。") from None


def json_chat(instructions, data, max_tokens=1000):
    if using_gpt():
        return gpt_json(instructions, data, max_tokens=max_tokens)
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
