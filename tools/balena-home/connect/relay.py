"""Omat Connect relay and session issuer. Only the SNI port is public."""
import asyncio
from datetime import timedelta
import hashlib
import hmac
import os
from pathlib import Path
import re

from aiohttp import web
from cryptography.fernet import Fernet
from snitun.server.run import SniTunServerSingle
from snitun.utils import CIPHER_GCM_SIV
from snitun.utils.aes import generate_aes_keyset
from snitun.utils.server import generate_client_token

from session import connect, domain
from enrollment import Registry

BASE = domain(os.environ["OMAT_CONNECT_DOMAIN"])
DEVICES = Path("/registrations")
os.umask(0o077)
registry = Registry()
# Restart invalidates old tickets. Long-lived device credentials never leave
# the device except in an authenticated request to the HTTPS issuer.
KEYS = [Fernet.generate_key().decode("ascii")]


def ticket(host):
    key, iv = generate_aes_keyset()
    token = generate_client_token(KEYS, timedelta(hours=7), host, key, iv, CIPHER_GCM_SIV)
    return {"host": host, "ticket": token.decode("ascii"), "key": key.hex(), "iv": iv.hex()}


async def issue(request):
    device = request.match_info["device"]
    auth = request.headers.get("Authorization", "")
    if not re.fullmatch("[a-f0-9]{24}", device) or not re.fullmatch("Bearer [a-f0-9]{64}", auth):
        raise web.HTTPForbidden()
    legacy = DEVICES / device
    if legacy.is_file():
        expected = legacy.read_text().strip()
        authorized = hmac.compare_digest(expected, hashlib.sha256(auth[7:].encode()).hexdigest())
    else:
        body = await request.read()
        authorized = body.isascii() and registry.authorize(device, auth[7:], body.decode('ascii'))
    if not authorized:
        raise web.HTTPForbidden()
    return web.json_response(ticket(device + "." + BASE), headers={"Cache-Control": "no-store"})


async def control():
    # The base domain reaches the issuer's Caddy through a reserved local
    # SniTun peer. All other hostnames terminate TLS at their own Dell.
    while True:
        try:
            await connect("127.0.0.1", 443, "issuer", 443, ticket(BASE))
        except Exception as error:
            print("Issuer reconnecting:", type(error).__name__)
        await asyncio.sleep(1)


async def permit(request):
    return web.Response(status=204 if request.query.get("domain") == BASE else 403)


async def run():
    server = SniTunServerSingle(KEYS, host="0.0.0.0", port=443)
    await server.start()
    app = web.Application(client_max_size=1024)
    app.router.add_get("/permit", permit)
    app.router.add_post("/v1/session/{device}", issue)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    control_bind = os.environ.get("OMAT_CONNECT_CONTROL_BIND", "0.0.0.0")
    await web.TCPSite(runner, control_bind, 9000).start()
    task = asyncio.create_task(control())
    try:
        while True:
            await asyncio.sleep(10)
            for peer in list(server.peers.iter_peers()):
                if peer.hostname == BASE:
                    continue
                device = peer.hostname.split(".", 1)[0]
                if not peer.is_valid or not ((DEVICES / device).is_file() or registry.active(device)):
                    server.peers.remove_peer(peer)
                    if peer.multiplexer:
                        peer.multiplexer.shutdown()
    finally:
        task.cancel()
        await runner.cleanup()
        await server.stop()
        await server.peers.close_connections()


if __name__ == "__main__":
    asyncio.run(run())
