"""Server-owned mailbox endpoints and credential bindings."""
from dataclasses import dataclass
import os


@dataclass(frozen=True)
class MailProvider:
    imap_host: str
    smtp_host: str
    address_key: str
    password_key: str

    @property
    def address(self):
        return os.environ.get(self.address_key, "").strip().lower()


NETEASE = MailProvider("imap.163.com", "smtp.163.com", "QUOTE_IMAP_ADDRESS", "QUOTE_IMAP_PASSWORD")
ZOHO_CN = MailProvider("imap.zoho.com.cn", "smtp.zoho.com.cn", "QUOTE_ZOHO_ADDRESS", "QUOTE_ZOHO_APP_PASSWORD")
PROVIDERS = {"163": NETEASE, "zoho-cn": ZOHO_CN}


def active_provider():
    key = os.environ.get("QUOTE_MAIL_PROVIDER", "163")
    if key not in PROVIDERS:
        raise ValueError("Unknown server mailbox provider.")
    return PROVIDERS[key]
