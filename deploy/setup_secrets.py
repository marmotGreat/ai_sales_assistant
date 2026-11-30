"""Initialize the Compose secret files on the Linux host before its first launch."""
from getpass import getpass
import os
from pathlib import Path
import secrets


def main():
    if os.geteuid() != 0:
        raise SystemExit("Run as root to grant the container user access to its mounted secrets.")
    directory = Path(__file__).resolve().parents[1] / ".private"
    os.umask(0o077)
    directory.mkdir(mode=0o700, exist_ok=True)
    for name, prompt in (("deepseek_key", "DeepSeek API key"), ("imap_code", "163 IMAP authorization code"),
                         ("operator_password", "")):
        path = directory / name
        if path.exists():
            if not path.is_file() or not path.stat().st_size:
                raise SystemExit(f"Check the existing {path.name} file before continuing.")
        else:
            value = getpass(prompt + ": ").strip() if prompt else secrets.token_urlsafe(28)
            if not value:
                raise SystemExit(f"{name} is required.")
            with path.open("x", encoding="utf-8") as output:
                output.write(value)
        os.chown(path, 10001, 10001)
        path.chmod(0o400)
    print("Compose secrets are ready. The sales login password is in .private/operator_password.")


if __name__ == "__main__":
    main()
