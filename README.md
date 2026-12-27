[![Hallo Inge — The open senior tablet. A family video call between a tablet and a phone.](https://raw.githubusercontent.com/halloinge/.github/main/profile/hallo-inge.svg)](https://halloinge.com/#einblicke)

<p align="center">
  <strong><a href="https://halloinge.com">Website</a></strong> &nbsp; · &nbsp;
  <strong><a href="https://halloinge.com/docs">Documentation</a></strong> &nbsp; · &nbsp;
  <strong><a href="https://github.com/halloinge/halloinge/discussions">Discussions</a></strong>
</p>

**Hallo Inge** is open-source tablet software for older adults and their families.
The home screen can be as simple as one large button to call Anna. Add a photo album,
a favorite radio station or a calendar as needed. Family members and caregivers can
share photos, add appointments and manage the tablet from the companion app.

> [!NOTE]
> Hallo Inge is experimental research software. Use test data when trying the apps.

## Get started

- **Try the demo** in [English](https://halloinge.com/#einblicke) or [Deutsch](https://halloinge.com/de#einblicke). Switch between one button, three favorites and the full menu.
- **Set up a device** with the [getting started guide](https://halloinge.com/docs/getting-started).
- **Run it yourself** with the [local development instructions](#local-development) or the [full Dokploy installation](docs/dokploy.md).
- **Join the community** to [ask a question](https://github.com/halloinge/halloinge/discussions/categories/q-a), [suggest an idea](https://github.com/halloinge/halloinge/discussions/categories/ideas) or [show your setup](https://github.com/halloinge/halloinge/discussions/categories/show-and-tell). English and German are welcome.

## Features

- **Video calls.** Draw together or play piano, glockenspiel and drums in sync during a [call](#video-calls). You can also play solo, generate pictures to color in and save your artwork as a PNG.
- **Daily routines.** Schedule [appointments and reminders](#personal-calendar-and-reminders), [regular check-ins](#proactive-check-ins-and-daily-routines), gentle exercises and conversations about life stories in the companion app.
- **Home controls.** Choose which [Home Assistant](#home-assistant) lights, scenes, covers and sensors appear in the *Zuhause* app. Show weather information and receive safety alerts across the device app.
- **Device settings.** Adjust screen brightness locally or remotely on Raspberry Pi and Windows kiosks. Pair Bluetooth speakers and select audio output on Raspberry Pi from the companion app. Set up Wi-Fi through NetworkManager on Balena devices.
- **Research features.** Explore pose estimation with YOLO, AI-assisted medication intake and fall detection. You can also connect an external ANABOX smart medication dispenser and calendar.
- **Desktop apps.** Install the Electron app on Windows, macOS or Linux. On Windows, it includes the launch, permission, Wi-Fi and brightness controls from the former CLI.

## Explore the repository

| Component | What you’ll find |
| --- | --- |
| [Device app](deviceapp/) | React and Vite frontend, Express server, Electron kiosk and Android client |
| [Companion app](companion/) | Web app, native wrappers, API and shared libraries for family members and caregivers |
| [Pose detection](yolo/) | Optional FastAPI service for YOLO |
| [Tools](tools/) | Self-hosting, device setup and community app tools |
| [Website source](https://github.com/halloinge/website) | Interactive demo, documentation and image builder in a separate repository |

Express serves the compiled device app, HTTP API, OIDC integration and both WebSocket
endpoints on one port. The `/realtime` endpoint handles audio chat and `/calls` handles
WebRTC signaling. Pose estimation runs in a separate service.

### Developer guides

- [Companion self-hosting, Better Auth, OIDC and OpenHealth](docs/companion-auth.md)
- [Apps, store and local MCP server](docs/apps.md) · [Publishing community apps](docs/community-apps.md)
- [Design systems and patterns](docs/designsysteme.md) · [Device app catalog](https://designsystem.halloinge.com/) · [Companion app catalog](https://designsystemcompanion.halloinge.com/)

## Local development

Use Node.js 24 for local development. The companion workspace also uses Yarn 1.
For the optional pose detection service, install Python 3.

### Device app

From the repository root, install the dependencies and start the development servers.

```bash
cd deviceapp
npm ci --legacy-peer-deps
npm run dev
```

Open [the device app](http://localhost:3203) in your browser. Vite runs on port `3203`
and Express on port `3204`. For local configuration, copy `deviceapp/sample.env` to
`deviceapp/.env`. Production containers exclude `.env` files and receive their
environment from Balena, Dokploy or Coolify at runtime.

The [companion setup guide](companion/README.md) covers the web app and API.
With the respective development servers running, you can preview the
[device app](http://localhost:3203/design-system) and
[companion app](http://localhost:9200/design-system) design systems locally.

### Pose detection (optional)

In a second terminal, start YOLO from the repository root. The service listens on port `8000`.

```bash
cd yolo
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python yolo_server.py
```

## Production artifacts

`npm run build` creates two artifacts under `deviceapp/`:

- `dist/`: the Vite frontend, including files copied from `public/`
- `server-dist/`: the compiled Express backend

The production images contain those directories plus production Node dependencies. Source `.env` files, `.npmrc`, frontend source, and framework build caches are not copied into the runtime image.

The Express health endpoint is `/healthz`. The YOLO health endpoint is `/health`.

## Runtime environment

The frontend receives an explicit public allowlist from `/runtime-config.js`. These values remain runtime-configurable and do not need to be available during the Vite build:

```bash
AUTH_MODE=memo-api-key
NEXT_PUBLIC_MEMO_WSS_URL=
NEXT_PUBLIC_DEVICE_ID=
NEXT_PUBLIC_AVATARMEDIKI_DEVICE_ID=
NEXT_PUBLIC_CALENDAR_ID=
NEXT_PUBLIC_WEBRTC_ICE_SERVERS=
NEXT_PUBLIC_WEATHER_LOCATION=Leipzig
```

Secrets stay server-side. Depending on the enabled features, configure:

```bash
MEMO_API_KEY=
MEMO_API_URL=
OPENAI_API_KEY=
OPENAI_REALTIME_MODEL=
OPENAI_REALTIME_URL=
OPENWEATHERMAP_API_KEY=
PAPERLESSPAPER_API_URL=
PAPERLESSPAPER_PAPER_ID=
HOME_ASSISTANT_URL=
HOME_ASSISTANT_TOKEN=
HOME_ASSISTANT_ENTITIES=
DESKTOP_RELEASE_GITHUB_TOKEN=
YOLO_URL=http://yolo:8000
```

For optional device login set `AUTH_MODE=oidc` and register `/auth/callback` on this device origin. Then also configure `APP_BASE_URL`, `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_SECRET`, and either `OIDC_CLIENT_SECRET` or the client-assertion signing variables. `APP_BASE_URL` must be the public HTTPS URL when the application is behind Dokploy or Coolify.

`OPENAI_API_KEY`, `MEMO_API_KEY`, OIDC secrets, and other server-only settings must never be renamed to `NEXT_PUBLIC_*` or exposed through runtime config.

Spotify's Web Playback SDK requires a Premium account. The companion API stores
an encrypted refresh token per patient; assigned devices fetch short-lived tokens
through their authenticated device key. Connect the account in the companion app.
See [companion API Spotify setup](companion/packages/api/README.md#patient-spotify-connection).
The device app no longer needs Spotify OAuth environment variables.

## Home Assistant

The device app can connect to one Home Assistant instance through its
server-side REST API. The browser never receives the Home Assistant URL or
access token. Configure the connection on the device deployment:

```bash
HOME_ASSISTANT_URL=http://192.168.1.50:8123
HOME_ASSISTANT_TOKEN=replace_with_a_dedicated_access_token
HOME_ASSISTANT_ENTITIES=light.wohnzimmer,scene.gute_nacht,cover.schlafzimmer,sensor.wohnzimmer_temperatur,binary_sensor.balkontuer,alert.herd
```

Only the comma-separated entity allowlist is returned to the browser. Version
one supports controlling `light`, `scene`, and `cover` entities; `sensor` and
`binary_sensor` entities are read-only. Allowlisted `alert` entities create a
global warning and can only be acknowledged with the fixed `alert.turn_off`
service. Home Assistant retains the safety logic and determines when an alert
returns to `idle`. Locks, alarm panels, sirens, climate controls, free service
names, and client-supplied URLs are rejected. Enable and
position the initially hidden "Zuhause" tile in the companion app's main-menu
settings after the device connection has been configured.

For Balena devices, use a Home Assistant address that is reachable from the
`next-pwa` container, normally a stable LAN IP or locally resolvable hostname.
A hosted Dokploy instance also needs a private network or VPN route to reach a
Home Assistant instance inside a home network.

The companion API owns the server-side YouTube Data API v3 key for configured
playlist contents and video search. Enable that API in Google Cloud and set
`YOUTUBE_API_KEY` in the companion API deployment; it is never included in
`/runtime-config.js` or the device deployment. The browser calls the companion
endpoint directly with its device-scoped credential, so configure a public
`COMPANION_API_URL` (or companion WebSocket URL) and allow the device app
origin through the companion API CORS allowlist. YouTube playlists are
configured per patient in the companion app at `/<organization>/apps/youtube`.

## Video calls

In the companion app, open `/<organization>/apps/call`, select the patient,
and save the organization users who may call them. The paired AvatarMediKi
loads that list through its shared device-settings query. Companion saves
trigger a live invalidation over `/v1/companion/ws/sync`. Calls use WebRTC;
the companion API relays only signaling at `/v1/companion/ws/calls`.

An active video call can be expanded to a conference with up to eight total
participants. The device can invite additional allowlisted relatives from the
call overlay; a companion user can minimize the call, open another patient's
device view, and add that AvatarMediKi. Media stays end-to-end between the
browsers in a small WebRTC mesh while the signaling relay only maintains room
membership and forwards SDP/ICE messages.

On the device, **Einstellungen → Videoanrufe** can optionally enable automatic
answering. Incoming WebRTC video calls still ring normally and can be declined;
without an action the device accepts them after 30 seconds. This is disabled by
default and never applies to Twilio telephone calls.

The paired browser opens same-origin `/calls`. Express forwards the first
authentication frame to `MEMO_API_URL` at `/companion/ws/calls`. The API
verifies the device key, patient and organization before sending `ready`.
The companion app derives its call socket from `REACT_APP_SERVER_BASE_URL`
and authenticates with its current token and organization. Both paths use
the same relay. A URL parameter cannot register a caller.

Set `MEMO_API_URL` to the Companion API including `/v1`. Its server routes
must support WebSocket upgrades and `GET /v1/devices/session`. Deploy the
Companion API and both clients together. The old standalone relay and
shared device credential are no longer supported. Use synthetic data for
the first pairing after a rollout. Verify the previous release as a complete
set before rolling back.

### Music-making during calls

Both participants can independently choose piano, glockenspiel, or drums and
play together while the call video remains visible. Notes are synthesized
locally in each browser and sent as allowlisted events over the existing
ordered WebRTC data channel. This avoids microphone noise suppression and does
not require another server endpoint or port.

## Personal calendar and reminders

Personal appointments are configured per patient in the companion app at
`/<organization>/apps/calendar`. They are stored separately from the ANABOX
medication calendar, converted using the patient's configured time zone, and
synchronized to the paired device through the existing settings snapshot.
The device keeps the last valid snapshot for offline reminders and records a
patient-specific local acknowledgement when a reminder is dismissed. Dismissing
an appointment reminder never records a medication intake.

The same page can connect one public HTTPS iCalendar/ICS feed per patient. An
optional filter key selects events whose `CATEGORIES` token or
`X-AVATARMEDIKI-KEY` value matches exactly (case-insensitive), so several
patients can safely use different views of the same feed. For example, the key
`patient-erika` matches `CATEGORIES:patient-erika`. The key is a selector, not
an access credential. Feed URLs are write-only, encrypted by the companion API,
and must never be placed in device settings. Imported alarms, descriptions, and
attendee data are ignored; public appointments are display-only and do not
create reminders.

## Proactive check-ins and daily routines

Caretakers configure patient-specific check-ins and recurring routines at
`/<organization>/apps/daily-routines`. Each entry has a local time, weekdays,
prompt, response choices, and an optional snooze interval. The paired device
uses the patient's configured clock time zone and shows the prompt globally,
including while another device app is open.

The device keeps the last valid plan and its acknowledgements per patient in
local storage. Responses are queued offline and uploaded idempotently after the
connection returns. Caretakers can review recent responses on the same
companion page. Active medication intake and already-visible urgent
notifications take priority over routine prompts.

## Package sources

Both apps use the MIT-licensed Tabler Icons React package.
Both builds install from public registries. Remove old npm registry credentials
from the Docker build settings. The companion helpers are a local Yarn workspace.

## Deployment on Balena

The [build guide](tools/balena-home/README.md) covers the local device app,
companion app, API, MongoDB and kiosk. The root Compose file still runs
the hosted kiosk by default.

[Omat Connect for balenaOS](tools/balena-home/connect/README.md) adds an
optional relay and automatic HTTPS for QR setup in a phone browser. Its
integration test runs on a private Docker network with a local ACME server.

For an optional Home Assistant OS VM (Supervisor and app/add-on store) on the same device, see
[the opt-in setup](deviceapp/electron/balena/HOME-ASSISTANT.md). Its preparation
command does not deploy anything. The default deployment stays Omat-only.

The white-on-black [Omat boot splash](deviceapp/electron/balena/splash/README.md)
is configured through Balena's `BALENA_HOST_SPLASH_IMAGE` host setting. The
included PNG matches the Dell tablet's 1920 × 1280 display.

Balena runs an Electron kiosk based on
[avatar-base](https://github.com/smarthomeagentur/avatar-base), with X11, udev,
PulseAudio/BlueZ and access to the host NetworkManager. The only service is
`next-pwa` (the historical Balena identifier); its build context is
`deviceapp/electron/`. Both amd64 tablets and ARM64 Raspberry Pi are supported
by the image. **No device-app frontend, Express backend or YOLO is built or
started on the device.** Hosted deployment remains unchanged.

```bash
KIOSK_URL=https://omat.wirewire.de/
```

Electron loads that URL directly. Its HTTPS redirect is permitted for the
same host, including camera/microphone permission and native IPC checks.
`KIOSK_URL` takes precedence over the old `AVATARMEDIKI_APP_URL` setting.
The website's APIs, authentication, `/realtime` and `/calls` stay same-origin
on the hosted server. Server secrets belong there, not in Balena variables.

The native preload bridge keeps Wi-Fi scans/connections, battery/network
status, brightness, Bluetooth audio and the D100H controller on the device.
When the page cannot load, a bundled offline Wi-Fi screen with the same German
keyboard library allows provisioning without a web-app build or Internet
connection. It retries the site after connectivity returns and preserves the
form during unsuccessful probes. Existing NetworkManager profiles remain on
the host. Electron/WhatsApp profiles remain in `settings:/data`.

Set the Balena device/service variable `KIOSK_DEBUG_GUI=0` (or `false`) to hide
the bottom-right **Menü** button and disable the local diagnostic overlay after
the kiosk restarts.
The default is hidden. Set it to `1` (or `true`) only for maintenance.
Automatic offline Wi-Fi setup, including its on-screen keyboard, remains
available even when the diagnostic overlay is disabled. This is a native kiosk
setting and is not exposed through the hosted site's runtime configuration.

The local **Menü** button at the bottom right opens the avatar-base diagnostic
controls, independently of the hosted site or offline recovery page:

- **Aus / Reboot / Reload** use the Balena supervisor to shut down the device,
  reboot it, or restart this fleet's application; the Compose supervisor API
  label supplies credentials only to Electron's main process. Update locks are
  respected. Each action has a local confirmation dialog.
- **Cache** clears the OMAT cache and reloads the website. Explicitly select the
  additional checkbox to also erase its logins and website data. The separate
  WhatsApp profile and host Wi-Fi profiles are preserved.
- **Helligkeit / Lautstärke** control Linux backlight and the current PulseAudio
  default output. **WLAN** shares the offline form and German on-screen keyboard,
  including hidden SSIDs and enterprise Wi-Fi. Battery/network status is live.
- **Dashboard** offers actual output/port selection (speakers/headphones),
  left/right/stereo and sequential channel tests, microphone gain and supported
  hardware boost, a level meter, a three-second recording with playback, camera
  selection/preview/snapshot and restart, D100H status, versions and GPU status.
  Camera/microphone streams and test tones stop when leaving the dashboard.
- **Vollbild / URL** returns to the running application or loads another path on
  the configured OMAT origin. Change `KIOSK_URL` in Balena to select another site.

The dashboard's **USB-Kameratreiber neu laden** action reloads a detected
`uvcvideo` module without forcing a busy driver. Other camera drivers need their
matching host installation; the Intel IPU6/SoundWire build/patch scripts from
upstream are not run automatically. Unsupported hardware controls are indicated
as unavailable. See the [device acceptance checklist](deviceapp/electron/balena/TESTING.md).

The tested Dell Latitude 7320 Detachable now uses a separately provisioned
[front-camera package](deviceapp/electron/balena/CAMERA.md): matching IPU6
modules and a pinned RGB-IR image processor expose **OMAT Frontkamera** at
1280 × 720 to Electron and the hosted website. The sensor starts on demand and
suspends after use. Corrected white-balance statistics and exposure metering
reduce the green cast; a soft highlight curve reduces hard clipping to white.
Image-quality limitations remain. The optional rear OV8856 package exposes a
second 1080p camera with the original Dell profile and hardware autofocus.

The existing hosted frontend already understands the native Wi-Fi/diagnostics
bridge. This change also updates its controller label and suppresses Chromium's
synthetic full-battery fallback on Linux; those two UI corrections take effect
with the next hosted web deployment, independently of the Balena image.

The container owns X11 and uses host networking, as in avatar-base. The former
`browser`, `xserver`, `balena-control` and `yolo` services are replaced by this
single kiosk service. Port `3007` is now a **loopback-only liveness endpoint**,
`http://127.0.0.1:3007/healthz`, not a local web app. There is no public hardware
HTTP API or remote-debugging port by default. Set `CHROMIUM_DEBUG_PORT` only
for a deliberate diagnostic session.

Deploy from the repository root after choosing the actual fleet or a device
in local mode (there is no longer a hardcoded deployment fleet):

```bash
balena login
balena fleets
balena devices --fleet <fleet-slug>
npm run deploy -- <fleet-slug-or-local-device-ip>
```

Verify the target device identity, architecture and online state before deploying; a fleet push
can update every device tracking its latest release. For one device, use local
mode or deploy a draft release and explicitly pin only the test device.

See [the kiosk environment example](deviceapp/electron/balena/sample.env) and
[upstream integration notes](deviceapp/electron/balena/UPSTREAM.md). Host D-Bus,
privileged mode, kernel-module/firmware access and `UDEV=1` are required. The
container uses the host's ALSA/V4L2 drivers; Dell SoundWire/IPU6 hardware still
requires a compatible balenaOS kernel and firmware. The upstream kernel-build
and fixed-password hotspot scripts are not run at boot.

Useful checks before deployment:

```bash
npm --prefix deviceapp/electron test
docker compose -f docker-compose.yml config
docker compose -f docker-compose.dokploy.yml config
bash -n deviceapp/electron/balena/start.sh deviceapp/electron/start-electron.sh
docker build --platform linux/arm64 -t omat-kiosk deviceapp/electron
```

On the actual device, check the display and touch input, offline Wi-Fi setup,
Wi-Fi switching and persistence after reboot, battery/charging status,
brightness, microphone/camera access, internal and Bluetooth audio, D100H and
WhatsApp persistence. A Pi with no battery must report unavailable, not 0%.
Electron is the primary runtime; a Chromium fallback is not silently enabled
because it would lose the native preload and WhatsApp integration.

## Deployment on Dokploy

For the full stack use [docker-compose.dokploy.full.yml](docker-compose.dokploy.full.yml). The [installation guide](docs/dokploy.md) covers domain setup, secret generation, first login, pairing and backups.

For community apps with Docker backends, choose one [self-hosting option](docs/dokploy.md#selfhosting-mit-docker-runner).

- **On Linux**, [docker-compose.rootless.yml](docker-compose.rootless.yml)
  connects the runner to a [dedicated rootless Docker service](tools/omat-runner/README.md#rootless-worker-auf-linux)
  on the same host. This avoids a privileged worker and requires a separate Linux account, systemd and cgroup v2.
  The worker shares the host kernel.
- **On a dedicated VM**, [docker-compose.selfhost.yml](docker-compose.selfhost.yml) starts both the runner and a
  Docker-in-Docker worker. The worker runs [in privileged mode](https://docs.docker.com/reference/cli/docker/container/run/#privileged).

By default, the first account registered with the setup code on an empty instance gets
`runner-admin`. A group manager with this role can approve individual image digests in the app store.
Existing accounts keep their roles.

To run the device app on the device itself, generate the server environment with
`bash tools/dokploy-env.sh companion.example.org --local-device`. Append
`--with-runner` when setting up a new installation with the integrated runner. This keeps the
companion services in Dokploy and scales the hosted `web` service to zero. On the
device, run [the local stack](docker-compose.device-local.yml) with the public
companion hostname and open `http://127.0.0.1:3000/`. The Balena kiosk alone
still requires a running device app.

### Device app and YOLO only

Use `docker-compose.dokploy.yml` with an existing companion service. It builds two containers:

- `web`: Vite/Express on internal port `3000`
- `yolo`: FastAPI/YOLO on internal port `8000`

Dokploy source settings:

- source: this Git repository
- Compose file: `docker-compose.dokploy.yml`
- build context: repository root
- public service and port: `web`, `3000`

Put runtime values in Dokploy's Compose environment field. The Compose file forwards an explicit allowlist and does not require or load a checked-in root `.env` file.

At minimum:

```bash
PORT=3000
AUTH_MODE=memo-api-key
MEMO_API_KEY=replace_me
MEMO_API_URL=https://companion.example.org/v1
OPENAI_API_KEY=replace_me
YOLO_URL=http://yolo:8000
```

Add the public patient/device variables and any OIDC, weather, realtime, or PaperlessPaper values required by the deployment.

Dokploy should attach the public domain to the `web` service's internal port `3000`. Do not add `3000:3000`, and keep YOLO private. The reverse proxy must permit WebSocket upgrades for `/realtime` and `/calls`; both use the same public HTTPS port as the application.

The web service waits for the YOLO health check during initial Compose startup. A later temporary YOLO outage does not require the Express process to restart.

Wi-Fi control is disabled in the hosted container because it has no access to the Raspberry Pi host's NetworkManager.

## Deployment on Coolify

The root `Dockerfile` builds a single container containing Vite/Express and YOLO. Configure:

- Dockerfile: `Dockerfile`
- build context: repository root
- public port: `3000`

Minimum runtime values:

```bash
PORT=3000
YOLO_PORT=8000
YOLO_URL=http://127.0.0.1:8000
AUTH_MODE=memo-api-key
ENABLE_WIFI_CONTROL=false
OPENAI_API_KEY=replace_me
```

The startup script launches YOLO on `YOLO_PORT`, waits until it is listening, and then starts Express on `PORT`. Port `8000` is internal to the container; only port `3000` should be public. HTTP and both WebSocket endpoints share port `3000`.

## Verification

After deploying, verify:

```text
GET /healthz       -> 200 from Express
GET /              -> Vite application
GET /menu          -> Vite application after a direct navigation
POST /api/yolo     -> reaches the internal YOLO service
WS  /realtime      -> OpenAI realtime bridge upgrades
WS  /calls         -> call signaling upgrades
```

On Balena, verify that the kiosk loads `KIOSK_URL` and the hosted Wi-Fi settings use the local Electron/NetworkManager bridge; test offline setup after a cold start.

The reusable HTTP and call-signaling smoke suite can be run against any deployment using device pairing from `deviceapp/`:

```bash
BASE_URL=https://your-deployment.example npm run smoke
```

## License

Original code is available under the [MIT License](LICENSE). Third-party software, models, media and trademarks retain their respective terms.

## Acknowledgments

- [PrivacyLens](https://www.techbriefs.com/component/content/article/51169-privacylens-can-turn-you-into-a-stick-figure)
- [React](https://react.dev/)
- [Vite](https://vite.dev/)
- [Express](https://expressjs.com/)
- [FastAPI](https://fastapi.tiangolo.com/)
- [YOLO](https://github.com/ultralytics/ultralytics)
