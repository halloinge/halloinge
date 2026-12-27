# Home Assistant browser remote access (Dokploy + Balena)

The Companion app opens the original Home Assistant UI in a separate browser
tab, through a dedicated HTTPS origin for each paired device. No client VPN or
home-router forwarding is required. This is an optional deployment; the normal
Balena stack remains unchanged.

## Architecture and boundaries

- Companion API: existing caretaker authentication and organization membership,
  per-device tunnel provisioning/revocation, encrypted 60-second launch tickets.
- Dokploy gateway: consumes each ticket once via POST, sets an HttpOnly, Secure,
  host-only cookie, forwards HTTP streams and WebSocket upgrades to private FRP.
- FRP 0.68.0: established reverse-tunnel transport, compiled without its admin UI.
  The mandatory server plugin validates the device key with the Companion API on
  Login, NewProxy, Ping and NewWorkConn. Only one HTTP hostname per device is allowed.
- Balena `home-assistant-remote`: makes an outbound, certificate-verified TLS
  connection to the tunnel server and forwards to a fixed local HA address.

Browser-to-Dokploy and Balena-to-FRP connections use TLS. Dokploy terminates TLS
and can read proxied traffic; this is **not Nabu Casa's end-to-end encryption**.
FRP's internal HTTP listener and plugin port must never be published. Do not
expose FRP's HTTP listener through a second Dokploy route: that would bypass the
gateway's caretaker check.

Gateway sessions last at most 15 minutes (or less if the caretaker token expires).
Every HTTP request and WebSocket upgrade rechecks caretaker access against the
API. Open streams are rechecked every 30 seconds and closed on revocation or an
API outage. There is no auth cache that permits requests during API failure.
Changing the device patient/organization, revoking its pairing credential,
rotating the tunnel key or disabling remote access invalidates existing access.
Companion logout alone does not revoke an already-issued Auth0 access token;
the 15-minute gateway cap still applies. Use **Fernzugriff deaktivieren** for
immediate device-wide revocation (open streams: at most 30 seconds).

Sessions and used-ticket IDs are held in memory: **run exactly one gateway
replica**, with no overlapping instances during deployment. Restarting it ends
browser sessions; reopen them in Companion. API and gateway share a dedicated
32-byte grant key. Never expose that key in browser runtime configuration.
The one-time installation key shown during provisioning is separate from both
the pairing key and HA user credentials; MongoDB stores only its SHA-256 hash.

## 1. Choose DNS names

Selected deployment names:

- `*.ha.omat.wirewire.de`: wildcard DNS to the Dokploy ingress. Each installation
  gets its own HTTPS certificate and router to gateway port **8080**.
- `ha-tunnel.omat.wirewire.de`: DNS to the Dokploy host, reachable TCP **7000**.
  This must be a direct DNS record if using a DNS provider's HTTP proxy.

The public TCP tunnel port is on the server, not on the home router. On networks
blocking outbound TCP 7000, publish the FRP listener on another permitted TCP
port and set `HA_REMOTE_SERVER_PORT` accordingly. It is not an HTTP endpoint;
a normal Dokploy HTTP domain route will not carry it.

The gateway matches only `<24-character-device-id>.ha.omat.wirewire.de`. Do not
mount the HA UI below `/home-assistant/` on the Companion origin; separate origins
isolate storage, login sessions and HA custom frontend code between installations.

## 2. Deploy the API and gateway in Dokploy

Deploy the modified Companion API and web app through their existing Dokploy
applications. Generate a dedicated grant secret, e.g. `openssl rand -hex 32`,
and store it in Dokploy's secret/environment configuration. Use the same value
on the API and gateway:

```dotenv
HA_REMOTE_DOMAIN=ha.omat.wirewire.de
HA_REMOTE_GRANT_KEY=<64 lowercase hex characters>
```

Create an additional **Compose** application, using this repository's
`companion/ha-remote/compose.dokploy.yml`. Its relative build context is
`companion/ha-remote/`. Set these additional variables on this application:

```dotenv
HA_REMOTE_API_URL=https://api.omat.wirewire.de/v1
HA_REMOTE_COMPANION_ORIGINS=https://companion.example.org
HA_REMOTE_TUNNEL_HOST=ha-tunnel.omat.wirewire.de
```

Replace `https://companion.example.org` with the actual Companion web origin.
Multiple exact Companion origins can be comma-separated, without spaces or
trailing slashes. The API URL must use HTTPS and include `/v1`. No API admin key
is configured in the gateway. It reuses the current caretaker's bearer token
only for access checks, never forwards it to Home Assistant, and never persists
it to disk.

In Dokploy, add two HTTPS domains to **gateway, port 8080**, selecting
Let's Encrypt: `ha-tunnel.omat.wirewire.de` and the installation's exact hostname
`<device-id>.ha.omat.wirewire.de`. The wildcard DNS record resolves installation
names; individual certificates use the existing HTTP challenge, so no AWS
credentials are needed. Add another exact HTTPS domain for every newly provisioned
installation before opening it from Companion.

The isolated `cert-sync` service reads Traefik's ACME directory read-only and
copies only the tunnel hostname's validated certificate/key into a private named
volume. It has no network access. FRP waits for the first certificate and reloads
automatically after renewal. No Docker socket or AWS key is mounted. This Compose
configuration assumes a single Dokploy host with its standard ACME directory.

Enable normal WebSocket upgrades; do not add HTTP basic auth or response
buffering. Do not attach routes to frps:8080 or gateway:8091. `dokploy-network`
must exist as an external network (adjust it if your installation differs).
Configure proxy upload limits/timeouts to accommodate the HA backups you use.

The Compose file exposes only the FRP TCP listener; the gateway is reached over
Dokploy's network. `GET /healthz` is a gateway-process health check, not proof of
HA availability. The Companion status separately reports recent tunnel contact.

## 3. Provision each Balena device

In Companion: **Apps → Home Assistant → Fernzugriff auf dem Gerät einrichten**.
A caretaker with `manageUsers` permission creates the installation key. Copy the
two one-time values into Balena's **device-specific service variables** for
`home-assistant-remote`:

```dotenv
HA_REMOTE_DEVICE_ID=<value from Companion>
HA_REMOTE_TUNNEL_KEY=<one-time value from Companion>
HA_REMOTE_DOMAIN=ha.omat.wirewire.de
HA_REMOTE_SERVER=ha-tunnel.omat.wirewire.de
HA_REMOTE_SERVER_PORT=7000
HA_REMOTE_LOCAL_HOST=127.0.0.1
HA_REMOTE_LOCAL_PORT=8123
```

Never configure one device's key as a fleet-wide variable. Replacing a key in
Companion invalidates the old one; update Balena immediately afterward. Do not
use an HA administrator token or the paired device key here.

For the repository's optional HA VM deployment, prepare a separate source tree:

```bash
npm run balena:prepare:home-assistant -- /absolute/path/to/new-balena-source --remote
```

The existing `--options /path/to/options.json` argument can also be used. Inspect
the staged manifest, then deploy that directory using your normal Balena flow.
The optional `docker-compose.home-assistant-remote.yml` adds the ARM64-compatible
client service. The default `docker-compose.yml` stays Omat-only. The tunnel
service is independent of the kiosk and HA VM and automatically reconnects.

For an already-running HA elsewhere on the LAN, merge the **remote overlay only**
with the normal Balena manifest and set `HA_REMOTE_LOCAL_HOST` and port to its
fixed address. This does not require deploying a second HA instance. Browser
requests cannot change this target. The existing staging command includes the
VM, so do not use that command for the external-HA case.

## 4. Configure Home Assistant

Use your own HA user account; use an HA administrator account for administration.
The gateway does not bypass HA authentication or inject a shared HA token.

Configure HA to trust its immediate proxy's **exact address**, as observed from
HA. With this repository's user-networked VM this can be the VM NAT gateway;
with local HA it can be loopback. Do not blindly trust all private networks.
Enable forwarded-header handling and set HA's external URL to
`https://<device-id>.ha.omat.wirewire.de` where integrations require it. Settings
location depends on HA version (HTTP settings moved into the UI in HA 2026.8).
The gateway removes client-supplied forwarded headers, and the FRP plugin
restores `X-Forwarded-Proto: https` after the internal HTTP hop.

Reference: https://www.home-assistant.io/integrations/http/

## Browser behavior and remaining live acceptance checks

Click **Zugang vorbereiten**, then **Home Assistant öffnen** within one minute.
The second click opens the tab without relying on an asynchronously created
popup. The actual HA UI handles dashboards, automations, integrations and HA
OS add-on ingress. Large HTTP payloads stream through without being buffered as
JSON. The gateway intentionally disables service workers/caching for this
remote origin and does not embed HA into the Companion document.

This is browser remote access, not an unrestricted LAN VPN. Add-ons exposing
separate ports or local URLs need their HA ingress support. Unauthenticated
webhooks are not exposed. WebRTC camera/audio connections may require separate
TURN infrastructure; an HTTP/WebSocket tunnel alone does not relay arbitrary
UDP. Do not promise those flows until tested against the actual installation.

Before production acceptance, test on the real HA installation from another
network: initial login/MFA, direct deep links, dashboards, automation editing,
integration OAuth callbacks, add-on ingress, backup upload/download, camera
streams, Safari/mobile Chrome, HA reboot, Balena restart, tunnel loss, key
rotation, patient reassignment, and permission removal. No live HA instance is
provided by the automated fixtures below.

## Verification

```bash
npm --prefix companion/ha-remote ci
npm --prefix companion/ha-remote test
node --test deviceapp/electron/balena/home-assistant/remote/start.test.cjs
cd companion
corepack yarn workspace @avatarmediki/companion-api test tests/unit/homeAssistantRemote.test.ts
corepack yarn workspace @avatarmediki/companion-web build
```

From the repository root, build and run an isolated real-FRP smoke test:

```bash
docker build -t omat-ha-gateway:test companion/ha-remote
docker build -t omat-ha-frps:test -f companion/ha-remote/Dockerfile.frps companion/ha-remote
docker build -t omat-ha-frpc:test deviceapp/electron/balena/home-assistant/remote
node companion/ha-remote/test/smoke.mjs
```

It creates a temporary CA, mock HTTPS authorization API and mock HA HTTP/WS
server, runs the actual gateway/FRP images, verifies TLS, binary upload/download,
WebSocket forwarding and revocation, then removes its containers/network/files.
No production service or credential is used. It does not test HA itself.
