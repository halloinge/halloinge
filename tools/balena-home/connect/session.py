"""One SniTun connection for one fixed Omat HTTPS endpoint."""
import asyncio
import logging
import re
from contextlib import suppress
from snitun.client.client_peer import ClientPeer
from snitun.client.connector import EndpointConnector
from snitun.utils import CIPHER_GCM_SIV, PROTOCOL_VERSION

# Never log session responses, headers, keys or invitations.
logging.getLogger("snitun").setLevel(logging.ERROR)
LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"


def domain(value):
    if len(value) > 225 or not re.fullmatch(rf"(?:{LABEL}\.)+[a-z]{{2,63}}", value):
        raise ValueError("Invalid Connect domain")
    return value


async def connect(relay, port, target, target_port, session, ready=None):
    """The broker cannot select the TCP destination on the device."""
    peer = ClientPeer(relay, port)
    await peer.start(
        EndpointConnector(target, target_port),
        session["ticket"].encode("ascii"),
        bytes.fromhex(session["key"]), bytes.fromhex(session["iv"]),
        protocol_version=PROTOCOL_VERSION, cipher=CIPHER_GCM_SIV,
    )
    monitor = asyncio.create_task(ready()) if ready else None
    try:
        # Reconnect with fresh session credentials before expiry.
        await asyncio.wait_for(peer.wait(), 6 * 3600)
    finally:
        if monitor:
            monitor.cancel()
            with suppress(asyncio.CancelledError):
                await monitor
        if peer.is_connected:
            await peer.stop()
