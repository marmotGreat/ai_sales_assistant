"""Receive into the private local workspace, or serve its loopback-only verification UI."""
import argparse
from getpass import getpass
import json
import os
from pathlib import Path
import secrets
import sys


ROOT = Path(__file__).resolve().parents[1]
ADDRESS = "aisalesdemo10086@163.com"


def configure():
    import ntsecuritycon
    import win32api
    import win32crypt
    import win32security

    private = ROOT / ".private"
    local = private / "inbox"
    local.mkdir(parents=True, exist_ok=True)
    token = win32security.OpenProcessToken(win32api.GetCurrentProcess(), ntsecuritycon.TOKEN_QUERY)
    try:
        sid = win32security.GetTokenInformation(token, win32security.TokenUser)[0]
    finally:
        token.Close()
    acl = win32security.ACL()
    acl.AddAccessAllowedAceEx(win32security.ACL_REVISION, 3, ntsecuritycon.FILE_ALL_ACCESS, sid)
    win32security.SetNamedSecurityInfo(str(local), win32security.SE_FILE_OBJECT,
        win32security.DACL_SECURITY_INFORMATION | win32security.PROTECTED_DACL_SECURITY_INFORMATION,
        None, None, acl, None)

    credentials = private / "connections.dpapi"
    if not credentials.exists():
        values = {"QUOTE_IMAP_PASSWORD": getpass("163 IMAP authorization code: ").strip(),
                  "QUOTE_DEEPSEEK_API_KEY": getpass("DeepSeek API key: ").strip()}
        if not all(values.values()):
            raise SystemExit("Both credentials are required.")
        encoded = win32crypt.CryptProtectData(json.dumps(values).encode(), "Quote workspace", None, None, None, 0)
        with credentials.open("xb") as output: output.write(encoded)
    values = json.loads(win32crypt.CryptUnprotectData(credentials.read_bytes(), None, None, None, 0)[1])
    for key in ("QUOTE_IMAP_PASSWORD", "QUOTE_DEEPSEEK_API_KEY"): os.environ[key] = values[key]
    os.environ.update(QUOTE_PRIVATE_MODE="1", QUOTE_IMAP_ADDRESS=ADDRESS,
                      QUOTE_DB=str(local/"accounts.sqlite3"), QUOTE_PROTOTYPE_DB=str(local/"workspace.sqlite3"))
    return local


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serve", action="store_true", help="Serve the local verification workspace and poll for new mail.")
    parser.add_argument("--port", type=int, default=8136)
    args = parser.parse_args()
    if sys.platform != "win32":
        parser.error("For Linux use Docker Compose.")
    local = configure()
    sys.path.insert(0, str(ROOT/"backend"))
    import live_mail
    import prototype_store as store
    scope = store.private_scope()
    if not args.serve:
        while live_mail.sync(scope):
            pass
        state = live_mail.status(scope)
        print(json.dumps({key: state[key] for key in ("address", "total", "unseen", "counts", "error")},
                         ensure_ascii=True), flush=True)
        return int(bool(state["error"]))

    from werkzeug.serving import make_server
    from server import app, init_db
    access = local / "local-login.txt"
    if not access.exists():
        with access.open("x", encoding="utf-8") as output:
            output.write("sales\n" + secrets.token_urlsafe(24) + "\n")
    username, password = access.read_text(encoding="utf-8").splitlines()
    os.environ.update(QUOTE_OPERATOR_USER=username, QUOTE_OPERATOR_PASSWORD=password)
    with app.app_context(): init_db()
    http = make_server("127.0.0.1", args.port, app, threaded=True)
    live_mail.start(scope)
    print(f"Local workspace on http://127.0.0.1:{args.port}/", flush=True)
    http.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
