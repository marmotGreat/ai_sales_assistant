"""Prepare and verify the standby Zoho China mailbox on the quotation server."""
import argparse
from getpass import getpass
import imaplib
import json
import os
from pathlib import Path
import re
import smtplib
import ssl
import sys
import tempfile

# Supports running from a checkout or from the two-module server zipapp.
if Path(__file__).is_file():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from mail_providers import ZOHO_CN


DIRECTORY = Path("/opt/lx-quotation/.private/mailboxes/zoho-cn")
OVERLAY = DIRECTORY / "compose.json"
PASSWORD = DIRECTORY / "app_password"


def save(path, data, *, credential=False):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as output:
        temporary = Path(output.name)
    try:
        with temporary.open("wb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        if credential:
            os.chown(temporary, 10001, 10001)
            temporary.chmod(0o400)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def address():
    return json.loads(OVERLAY.read_text())["services"]["sales"]["environment"][ZOHO_CN.address_key]


def stage(mailbox, image):
    if not re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}", mailbox, re.ASCII):
        raise SystemExit("Invalid mailbox address.")
    if not re.fullmatch(r"lx-quotation:zoho-[a-f0-9]{12,64}", image):
        raise SystemExit("Expected a locally built standby image.")
    DIRECTORY.mkdir(parents=True, mode=0o700, exist_ok=True)
    if OVERLAY.exists() and address() != mailbox:
        raise SystemExit("This standby profile belongs to a different address.")
    if PASSWORD.exists() and not OVERLAY.exists():
        raise SystemExit("Existing credential has no corresponding profile.")
    config = {
        "services": {"sales": {
            "image": image,
            "environment": {"QUOTE_MAIL_PROVIDER": "zoho-cn", ZOHO_CN.address_key: mailbox,
                            ZOHO_CN.password_key + "_FILE": "/run/secrets/zoho_app_password"},
            "secrets": ["zoho_app_password"],
        }},
        "secrets": {"zoho_app_password": {"file": str(PASSWORD)}},
    }
    save(OVERLAY, (json.dumps(config, indent=2) + "\n").encode())
    print("Standby profile:", mailbox)
    print("IMAP:", ZOHO_CN.imap_host, "993 TLS")
    print("SMTP:", ZOHO_CN.smtp_host, "465 TLS")
    print("Credential:", "present" if PASSWORD.is_file() else "pending")


def verify(mailbox, password):
    context = ssl.create_default_context()
    try:
        with imaplib.IMAP4_SSL(ZOHO_CN.imap_host, 993, ssl_context=context, timeout=15) as inbox:
            inbox.login(mailbox, password)
            if inbox.select("INBOX", readonly=True)[0] != "OK":
                raise imaplib.IMAP4.error("INBOX unavailable")
    except (OSError, imaplib.IMAP4.error, ValueError):
        raise SystemExit("IMAP verification failed. Check IMAP access and the app password.")
    print("IMAP login and read-only INBOX access verified.")
    try:
        with smtplib.SMTP_SSL(ZOHO_CN.smtp_host, 465, context=context, timeout=15) as smtp:
            smtp.login(mailbox, password)
    except (OSError, smtplib.SMTPException, ValueError):
        raise SystemExit("SMTP verification failed. Check SMTP access and the app password.")
    print("SMTP authentication verified.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    prepare = actions.add_parser("stage")
    prepare.add_argument("--address", required=True)
    prepare.add_argument("--image", required=True)
    actions.add_parser("set-password")
    actions.add_parser("verify-login")
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise SystemExit("Run with sudo on the quotation server.")
    os.umask(0o077)
    if args.action == "stage":
        stage(args.address.strip().lower(), args.image)
        return
    mailbox = address()
    if args.action == "set-password":
        if not sys.stdin.isatty():
            raise SystemExit("Use an interactive server terminal for hidden password entry.")
        password = getpass(f"Zoho app password for {mailbox}: ").strip()
        if not password:
            raise SystemExit("Empty password.")
        verify(mailbox, password)
        save(PASSWORD, password.encode("utf-8"), credential=True)
        print("Verified credential saved in the standby profile.")
    elif PASSWORD.is_file():
        verify(mailbox, PASSWORD.read_text(encoding="utf-8").strip())
    else:
        raise SystemExit("No standby credential yet. Use set-password in a server terminal.")


if __name__ == "__main__":
    main()
