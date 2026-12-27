"""Balena service. Only Caddy's device HTTPS listener is forwarded."""
import asyncio
import json
import os
from pathlib import Path
import random
import re
import time

import aiohttp

from session import connect, domain

HOST = os.environ["OMAT_CONNECT_HOST"]
DEVICE, _, BASE = HOST.partition(".")
domain(BASE)
if not re.fullmatch("[a-f0-9]{24}", DEVICE):
    raise ValueError("Invalid device hostname")
STATUS = Path("/run/connect/ready")
TOKEN = Path(os.environ.get("OMAT_KEY_FILE", "/var/lib/omat-connect/token"))


async def monitor():
    """Only enable invitations after DNS, relay, public TLS and API respond."""
    timeout = aiohttp.ClientTimeout(total=8)
    async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as http:
        while True:
            try:
                async with http.get(f"https://{HOST}/.well-known/omat-connect",
                                    allow_redirects=False) as response:
                    if response.status != 200 or await response.content.read(64) != b"omat-ready":
                        raise ValueError("Gateway pending")
                tmp = STATUS.with_suffix(".tmp")
                tmp.write_text(json.dumps({"host": HOST, "time": int(time.time())}))
                tmp.replace(STATUS)
            except (aiohttp.ClientError, OSError, ValueError, TimeoutError):
                STATUS.unlink(missing_ok=True)
            await asyncio.sleep(15 if STATUS.exists() else 4)


async def run():
    delay = 1
    while True:
        STATUS.unlink(missing_ok=True)
        started = time.monotonic()
        try:
            token = os.environ.get("OMAT_CONNECT_TOKEN") or TOKEN.read_text().strip()
            if not re.fullmatch("[a-f0-9]{64}", token):
                raise ValueError("Missing or invalid device credential")
            timeout = aiohttp.ClientTimeout(total=12)
            async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as http:
                async with http.post(f"https://{BASE}/v1/session/{DEVICE}",
                                     allow_redirects=False,
                                     headers={"Authorization": "Bearer " + token}) as res:
                    if res.status != 200:
                        raise ValueError("Device not authorized")
                    data = await res.json()
            if data["host"] != HOST:
                raise ValueError("Device mismatch")
            await connect(BASE, 443, "127.0.0.1", 8443, data, monitor)
        except Exception as error:
            print("Connect unavailable, retrying:", type(error).__name__)
        finally:
            STATUS.unlink(missing_ok=True)
        delay = 1 if time.monotonic() - started > 60 else min(60, delay * 2)
        await asyncio.sleep(delay + random.random())


if __name__ == "__main__":
    asyncio.run(run())
