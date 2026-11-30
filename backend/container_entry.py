"""Start the production TLS listener using a persistent certificate for the supplied IP."""
from ipaddress import ip_address
import os
from pathlib import Path
import subprocess
import tempfile


def main():
    os.umask(0o077)
    directory = Path("/var/lib/quotations")
    address = ip_address(os.environ["QUOTE_PUBLIC_IP"])
    cert, key = directory/"tls.crt", directory/"tls.key"
    if not cert.exists() or not key.exists():
        with tempfile.TemporaryDirectory(dir=directory) as tmp:
            new_cert, new_key = Path(tmp)/"tls.crt", Path(tmp)/"tls.key"
            subprocess.run(["openssl","req","-x509","-newkey","rsa:3072","-nodes","-days","365",
                            "-subj",f"/CN={address}","-addext",f"subjectAltName=IP:{address},IP:127.0.0.1",
                            "-keyout",str(new_key),"-out",str(new_cert)],check=True,stderr=subprocess.DEVNULL)
            new_key.replace(key)
            new_cert.replace(cert)
    os.execvp("gunicorn", ["gunicorn","--chdir","/app/backend","--bind","0.0.0.0:8443","--workers","1",
                           "--worker-class","gthread","--threads","8","--timeout","90",
                           "--certfile",str(cert),"--keyfile",str(key),"wsgi:app"])


if __name__=="__main__":
    main()
