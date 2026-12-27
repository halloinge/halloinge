"""Functional checks inside the disposable Connect lab."""
import http.client
import hashlib
import json
import os
from pathlib import Path
import ssl
import sys
import time

HOST = os.environ["OMAT_CONNECT_HOST"]
DEVICE, BASE = HOST.split(".", 1)
CONTEXT = ssl.create_default_context(cafile="/root.pem")


def status(host, path, headers=None):
    connection = http.client.HTTPSConnection(host, timeout=5, context=CONTEXT)
    try:
        connection.request("POST" if headers else "GET", path, headers=headers or {})
        response = connection.getresponse()
        return response.status
    finally:
        connection.close()


def wait_for_online(online):
    for _ in range(75):
        try:
            if Path("/run/connect/ready").is_file() == online:
                try:
                    code = status(HOST, "/.well-known/omat-connect")
                except (OSError, http.client.HTTPException):
                    code = None
                if (online and code == 200) or (not online and code is None):
                    return
        except OSError:
            pass
        time.sleep(2)
    raise RuntimeError("Unexpected relay state")


def check_offline():
    connection = http.client.HTTPConnection("127.0.0.1", 3000, timeout=5)
    headers = {"Origin": "http://127.0.0.1:3000", "X-Omat-Setup": "1", "Content-Type": "application/json"}
    for _ in range(60):
        try:
            connection.request("POST", "/local-setup/invite", "{}", headers)
            response = connection.getresponse()
            body = response.read()
            if response.status == 200:
                assert json.loads(body) == {"connecting": True}
                print("PASS No QR invitation before the relay is ready")
                return
        except (OSError, http.client.HTTPException):
            connection.close()
        time.sleep(1)
    raise RuntimeError("Local setup not running")


if sys.argv[1] == "offline":
    check_offline()
elif sys.argv[1] == "revoked":
    wait_for_online(False)
    print("PASS Revoked device no longer reachable through relay")
else:
    wait_for_online(True)
    wrong = {"Authorization": "Bearer " + "0" * 64}
    assert status(BASE, "/v1/session/" + DEVICE, wrong) == 403
    filename = hashlib.sha256(BASE.encode()).hexdigest() if os.getenv("OMAT_UNIVERSAL") else "token"
    actual = (Path("/var/lib/omat-connect") / filename).read_text().strip()
    assert status(BASE, "/v1/session/" + "f" * 24, {"Authorization": "Bearer " + actual}) == 403
    assert status(HOST, "/omat.crt") == 404
    assert status(HOST, "/home-start") == 404
    print("PASS Device-specific credentials and verified public path through SniTun")
