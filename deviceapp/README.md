# AvatarMediKi web application

The web application uses React with Vite for the browser bundle and Express for same-origin APIs, authentication, static files, and WebSocket upgrades.

## Development

The device app uses MIT-licensed Tabler Icons from the public npm registry. No registry credentials are required.

Use Node.js 20.19 or a newer supported release.

```bash
npm ci --legacy-peer-deps
```

Copy `sample.env` to `.env` for local-only configuration, then start the development server:

```bash
npm run dev
```

The command starts Vite on `3203` and Express on `3204`. Vite proxies API,
authentication, runtime-config, and WebSocket requests to Express.

To try the universal tablet setup, run `npm run dev:device` in this directory
and open the [device wizard](http://127.0.0.1:3210/home-start). This separate
preview requires Node.js 24, MongoDB 8 (`mongod` on PATH) and installed
dependencies in both workspaces. It starts an isolated test database and the
[companion app](http://127.0.0.1:3211/) on loopback. Wi-Fi and relay registration
are simulated. Choose **Am Gerät** and enter a first name or nickname.
**Einstellungen → Geräte-PIN** lets you optionally protect the settings later.
Under **Einstellungen → Fernzugriff** you can select the default relay or simulate
a self-hosted relay with **Eigenes Relay**. No account is created until you pair
a phone. Use test data only. Stopping the command discards the test
database. See the [walkthrough](../tools/balena-home/README.md#lokaler-gerätetest).

Open the [device app catalog](http://localhost:3203/design-system) to try the
components exported from `@/components/DeviceUI` with local examples.
See [design systems and patterns](../docs/designsysteme.md) for both apps.

Patient-facing UI changes follow the
[device app design guidelines](docs/design-guidelines.md). The document covers
the visual language, large-format interaction, accessibility, copy, reusable
patterns, and the review checklist for new or changed screens.

Device pairing is forwarded by Express to the companion API. For local
companion development, run its API on port `9002` and set
`MEMO_API_URL=http://localhost:9002/v1` in `deviceapp/.env`.

In device pairing mode the SPA and the initial pairing flow are public. Protected
services check the current device key and its patient assignment through
`GET /v1/devices/session` for each request. Set `MEMO_API_URL` to the
trusted Companion API including `/v1`. The device browser uses its own
pairing credential. No device credential is supplied by the deployment.
The same-origin `/calls` endpoint proxies authenticated signaling to the
Companion API. Configure both peers against the same API. Unscoped services
such as the server-wide Home Assistant and PaperlessPaper controls are
unavailable in device pairing mode. Local Electron Wi-Fi provisioning remains separate.

### Electron desktop app, native device controls, and WhatsApp

WhatsApp Web cannot be embedded by a regular browser iframe. The desktop build
therefore uses the Electron shell in `electron/`. It keeps the AvatarMediKi UI
and WhatsApp in separate renderer processes and places WhatsApp in a
`WebContentsView` only while `/menu/whatsapp` is open. The WhatsApp login is
stored in the persistent `avatarmediki-whatsapp` Electron partition.

To run the shell locally, start the normal development servers, then run the
shell in a second terminal:

```bash
cd electron
npm ci
npm start
```

Set `KIOSK_URL` (preferred on Balena) or `AVATARMEDIKI_APP_URL` to use another device-app origin. Set
`AVATARMEDIKI_FULLSCREEN=false` to start in a regular window. The legacy
`AVATARMEDIKI_KIOSK=false` setting and the `--windowed` argument remain
supported. Without an override, Electron starts in native fullscreen mode while
keeping the normal window controls and resizing enabled on macOS. Leaving
fullscreen there restores a freely resizable 1120 × 720 window with a minimum
size of 640 × 480 pixels. Hold a plain `X` during the first 1.5 seconds after
launch to leave fullscreen immediately. The application menu stays hidden;
context menus, external links, and developer tools stay disabled while
fullscreen is active; and `Cmd+Q` quits normally on macOS. Linux and Raspberry
Pi continue to use the locked fullscreen kiosk behavior. The Raspberry Pi
Compose stack sets the application URL and stores Electron data in the existing
`settings` volume.

Balena now builds only this Electron shell. Its avatar-base-derived startup
runs X11, udev and audio in the `next-pwa` service and loads
`KIOSK_URL=https://omat.wirewire.de/`; see the root README for deployment.
The optional [Hallo Inge TV setup and hardware test](docs/hallo-inge-tv.md)
explain HDMI-CEC switching and remote control on Raspberry Pi.
With `BALENA_KIOSK=1` and the maintenance override `KIOSK_DEBUG_GUI=1`,
a bundled local **Menü** overlay also provides the
avatar-base toolbar and audio/camera/Wi-Fi diagnostic dashboard. It remains
accessible offline and does not require building the device app. The diagnostic
view has its own sandboxed preload and session; remote website content cannot
invoke its supervisor or cache actions. See
[Balena verification](electron/balena/TESTING.md) for hardware acceptance.
Optional [remote screen access and Electron debugging](electron/balena/REMOTE-ACCESS.md)
provide password-protected noVNC viewing/control of the real X11 display and
loopback-only debug endpoints through Balena plus SSH. All are disabled by default.
The Balena kiosk handles hardware volume keys directly through Linux input and
PulseAudio, including while offline or in WhatsApp. Volume changes in 5% steps
within 0–100%; a mute key toggles mute. App controls and voice commands use the
same system output through the trusted Electron volume bridge; hardware changes
are reflected within about one second. App playback uses unity volume in this
mode. Browsers and older kiosks without this bridge retain app volume control.
Update both the Electron kiosk and hosted device app to enable unified volume. In the local **Menü → Ein/Aus-Taster**
selector, choose **Nur Bildschirm aus** to keep the app, audio and Wi-Fi running
while the backlight is off, or **Standby** for real host sleep (`s2idle` on Dell).
Press power again to restore the display or wake the tablet. Screen-only mode
blocks invisible touch/keyboard actions while allowing the power/volume keys;
it uses more battery than standby. The choice is saved on the tablet and
survives restarts. Existing devices default to standby until explicitly changed.
The Companion app owns the remote preference under **Apps → Bedienung →
Ein/Aus-Taster am Tablet**. Saving sends `deviceUi.powerButtonMode` through the
existing settings snapshot to paired devices. Supported native clients apply and
persist it, retrying if the helper is restarting. Missing preferences preserve
the existing local choice. Offline or sleeping tablets apply changes after
reconnecting; remote settings do not wake a suspended host. While a Companion
preference is set, it takes precedence over the local diagnostic selector.
See [hardware-button checks](electron/balena/HARDWARE-BUTTONS.md).
The tested Dell tablet also uses an optional, persistent
[SoundWire module bundle](electron/balena/AUDIO-MODULES.md), checked against its
exact model and kernel before loading. Its built-in IPU6 front camera uses a
separate [camera module bundle and Intel hardware image processor](electron/balena/CAMERA.md),
providing native 1920 × 1080 at 30 fps on demand with the original Dell RGB-IR
tuning. Electron and the hosted website use the same camera interface. A 720p
software fallback remains available. The optional rear OV8856 package adds a
separate 1080p camera with the original Dell profile and DW9714 autofocus; see
[electron/balena/CAMERA.md](electron/balena/CAMERA.md).
Linux Wi-Fi uses the existing `avatarmedikiShell.wifi` contract with `nmcli`
over host D-Bus, so credentials never go to the hosted web API. Battery data
comes from the host's `/sys/class/power_supply`, ignoring peripheral batteries
and using energy/charge counters if capacity is absent. The local recovery page
works before the remote site loads and bundles its own touchscreen keyboard.
It does not require the device-app React/Express build.

Custom WhatsApp styles live in `electron/whatsapp.css`. Electron injects the
file with user-level cascade priority after every document load. Prefer ARIA
roles and `data-testid` attributes over generated WhatsApp class names when
extending the stylesheet.

The same preload bridge exposes the allowlisted native screen-brightness API.
On Raspberry Pi/Linux it writes the kernel backlight exposed below
`/sys/class/backlight`; on Windows it uses `WmiMonitorBrightness`; on macOS it
uses the optional system `brightness` utility when installed. Unsupported
external monitors are reported as unavailable instead of being dimmed with a
browser-only CSS effect.

On Windows the desktop app also starts the origin-locked local device helper
that was previously available only through the Chrome CLI/ZIP launcher. The
Wi-Fi settings can therefore scan and connect through the native Windows WLAN
API from the installed app, while brightness continues to use the Electron WMI
bridge. The helper is bundled with the installer, binds only to
`127.0.0.1:17837`, accepts requests only from the configured HTTPS app origin,
and is stopped when the Electron process quits.

The main Electron renderer grants camera, microphone, fullscreen, and
same-frame display capture only to the configured device-app origin. External
pages do not inherit those permissions. This replaces the origin-specific
Chrome policies from the legacy Windows launcher.

The YouTube player in the Electron shell uses an ad blocker scoped to YouTube
frames. It loads maintained EasyList/uBlock-compatible ad filters, caches them
below `ELECTRON_USER_DATA_DIR`, refreshes stale filters in the background, and
falls back to a small bundled ruleset when the first download is unavailable.
This affects the Electron desktop app and Raspberry Pi browser service only;
regular browsers and the Android WebView keep their normal YouTube behavior.
Set `AVATARMEDIKI_YOUTUBE_AD_BLOCKING=false` only to disable the blocker for a
diagnostic launch.

The Electron shell also contains a native bridge for the Bluetooth-only Ulanzi
D100H. It detects `Ulanzi Dial` / `Dial Lite` (VID `fff1`, PID `0082`) and, only
while that controller is connected, controller support is enabled, and the
AvatarMediKi window has focus, registers its factory media signals globally.
The bridge forwards Previous Track, Next Track, Volume Up, Volume Down, and
Mute as `topLeft`, `topRight`, clockwise, counter-clockwise, and knob-press
controls. React then applies the remotely synchronized Companion mapping, so
the D100H itself does not need a stored profile or Ulanzi Studio.

macOS asks once for access under Privacy & Security → Accessibility; media-key
registration remains partial until that permission is granted. Linux/X11 grabs
the keys directly. Linux/Wayland uses the desktop Global Shortcuts portal and
may show a one-time compositor consent dialog. Windows runs without elevation.
If device discovery must be isolated during diagnostics, set
`AVATARMEDIKI_D100H_PRESENT=true` or `false`; production should leave the value
unset so the bridge cannot capture another keyboard's media keys without a
connected D100H.

On the Raspberry Pi, the same native bridge controls Bluetooth audio without
requiring interaction at the device. The companion app's Wiedergabe page can
start a scan, display devices known to BlueZ, pair/trust/connect a speaker,
select its PulseAudio sink, move active browser streams to it, disconnect it,
or switch back to the internal output. The selected Bluetooth address and the
previous internal sink are persisted below `ELECTRON_USER_DATA_DIR` and the
selection is restored after a restart.

The Balena `next-pwa` kiosk service ensures the host's BlueZ service is started,
starts a system PulseAudio daemon with the explicitly bounded
`electron/pulse-system.pa` configuration, and uses the host system D-Bus. It
therefore remains privileged and keeps the D-Bus, firmware, kernel-module,
UDEV, audio-group, and persistent `settings` volume access in
`docker-compose.yml`. The anonymous PulseAudio socket is Unix-only and remains
inside this container. Hosted and non-Linux Electron builds report Bluetooth
audio control as unavailable instead of attempting host changes.

To build installable desktop applications:

```bash
cd electron
npm ci
npm run dist:mac
npm run dist:win
npm run dist:linux
```

The macOS command creates a universal DMG and ZIP for Apple Silicon and Intel
Macs. The Windows command creates an x64 NSIS installer and ZIP. The Linux
command creates `.deb` installers and AppImages for x64 and ARM64. Artifacts
are written to `electron/release/`. Packaged applications use
`https://omat.wirewire.de/` unless `KIOSK_URL` or `AVATARMEDIKI_APP_URL` is set before launch.
Release builds still need the appropriate Apple Developer ID/notarization and
Windows code-signing credentials for warning-free public distribution.

### Android app

The Android target lives in `android/` and loads the same hosted device-app
origin in a full-screen landscape WebView. It keeps the existing same-origin
HTTP and WebSocket architecture, requests camera and microphone access for
calls and voice features, supports file selection and full-screen media, and
exposes app-local native screen brightness control.

Build and install a debug APK with:

```bash
cd android
./gradlew lintDebug assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The default origin is `https://omat.wirewire.de/`; pass an alternative secure
deployment with `-PappUrl=https://device.example.org/`. Android keeps Wi-Fi and
Bluetooth audio routing in system settings, and WhatsApp Web remains a desktop
shell feature. See [android/README.md](android/README.md) for release signing,
versioning, and CI secrets.

### Automatic website updates

Production device-app pages check `/app-version.json` every minute. Each Vite
build embeds the same generated ID in its browser bundle, HTML and version file.
Express serves that file without caching. Deploy the complete build as one unit,
and use the same built image for every replica.

When a different ID is confirmed on checks at least a minute apart, the app
reloads after two quiet minutes on the home screen or main menu. Calls, voice
sessions, medication observation/analysis and pending result uploads, reminders,
dialogs, media playback and maintenance postpone the reload. Settings, games and
other activity pages are never automatically reloaded. Background camera
previews alone do not block updates. The new HTML must also be reachable and
match the advertised build; network failures leave the existing app running.
A ten-minute session cooldown prevents rapid reload loops during a rollout.
Development mode does not run the updater.

Existing devices need **one initial page reload or kiosk restart after this
feature is first deployed**. Subsequent hosted website deployments are picked up
automatically at the next safe idle opportunity, including on Balena, without a
new kiosk release. Native Electron, hardware and OS changes still use their
respective update mechanisms. No update deadline overrides an active session.

Focused checks: `npx tsx --test src/lib/appAutoUpdate.test.ts server/routes/app-version.test.ts`.

### Native desktop updates

Installed desktop builds check for an update one minute after launch and then
every four hours. A new version downloads without a prompt and installs after
the device has been idle for five minutes, while active calls, WhatsApp, and
audible playback defer the restart. Installation is forced after 24 hours only
after those protected activities have ended. This is supported by signed macOS
builds, Windows NSIS installations, and writable Linux AppImages; Linux `.deb`
packages remain under the operating system's package management. Set
`AVATARMEDIKI_AUTO_UPDATE=false` only for diagnostics or managed deployments.
The first release containing this updater still has to be installed manually
on devices running an older build.

Desktop and Android releases are published together by
`.github/workflows/desktop-release.yml`.
After bumping `electron/package.json`, push the matching tag, for example
`desktop-v0.2.0`, and keep `android/gradle.properties` on the same version. The
workflow tests and builds each operating system on its native runner, builds
and verifies the signed Android APK, publishes stable artifact names to the
latest GitHub Release, and thereby updates the links on `/download-tools`
without a web deployment.
Because the source repository is private, configure the server-only
`DESKTOP_RELEASE_GITHUB_TOKEN` with read access to repository contents. Express
uses it to stream only the explicitly allowlisted release assets through
`/downloads/desktop/:asset`; the token is never added to runtime config or sent
to the browser. A fine-grained read-only token is sufficient.
Updater metadata and packages are exposed through the separate strict allowlist
at `/downloads/desktop/updates/:filename`. Configure `MAC_CSC_LINK`,
`MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, and
`APPLE_TEAM_ID` as GitHub Actions secrets for signed and notarized macOS
updates. Configure `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` for Authenticode
signed Windows updates. Signing keys and passwords must never be committed.
The release workflow rejects macOS packages without a Developer ID signature
and notarization ticket, Windows installers without a valid Authenticode
signature, and Android APKs without the configured release signature. Configure
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and
`ANDROID_KEY_PASSWORD` as GitHub Actions secrets. Signing keys and passwords
must never be committed.

### Legacy Windows Chrome kiosk launcher

The old Windows Chrome launcher remains in `windows-kiosk/` for existing
installations and as a temporary fallback. New installations should use the
Windows Electron desktop app. The legacy package starts a current-user
PowerShell helper bound only to `127.0.0.1:17837`,
then opens the hosted device app in a dedicated Chrome kiosk profile. The Wi-Fi
settings page and brightness app use that helper on Windows; other device
platforms keep their native paths. The helper accepts requests only from the
configured device-app origin and never writes Wi-Fi credentials to logs. Native
Windows brightness uses WMI and therefore usually controls integrated laptop or
all-in-one displays; external monitors may require DDC/CI manufacturer tooling.

Rebuild the public download after changing a launcher source file:

```bash
npm run build:windows-kiosk
```

The generated artifact is
`public/downloads/OMAT-Windows-Kiosk-Launcher.zip`. The helper needs no
administrator rights. Enterprise connections support PEAP/MSCHAPv2; other EAP
methods must be provisioned through Windows administration.

## Production build

```bash
npm run build
npm run start
```

The build creates:

- `dist/` for the Vite frontend
- `server-dist/` for the compiled Express backend

The production server listens on `PORT`, serves the frontend and API on the same origin, and handles `/realtime` and `/calls` WebSocket upgrades on that same port. `GET /healthz` is the container health endpoint.

For a local production smoke test in device pairing mode:

```bash
AUTH_MODE=memo-api-key PORT=3203 npm run start
BASE_URL=http://127.0.0.1:3203 npm run smoke
```

Public browser configuration is generated at runtime by `/runtime-config.js`. Production values come from the container environment; `.env` files are not copied into production images.

The [integrated home installation](../tools/balena-home/README.md#externe-dienste)
also supports OpenAI and weather keys stored by the Companion App. Its generator
sets `OMAT_PROVIDER_SOCKET_DIR` on the device server to the private directory
shared only with the local companion API. Leave it unset for hosted deployments.
Server environment values always take precedence.

## Spotify

Spotify playback uses the Web Playback SDK and requires a Spotify Premium
account. A caretaker connects it remotely in the companion app at
`/<organization>/apps/spotify` for the selected patient. The companion API stores
the encrypted refresh token per patient, independently of device/browser storage.
The device app fetches short-lived access tokens using `MEMO_API_URL` and its
paired device credential. Playlist allowlists remain patient-specific.

A replacement device uses the connection after it is paired and assigned to the
same patient. Unassign or revoke the old device if it should lose access.
Devices check connection status every 15 seconds and reset the player when the
connection changes. Spotify's own access tokens can remain valid until expiry;
disconnecting here prevents new tokens but is not a Spotify-side revocation.

Configure OAuth on the companion API as described in
[its Spotify setup](../companion/packages/api/README.md#patient-spotify-connection).
`SPOTIFY_CLIENT_ID`, `SPOTIFY_COOKIE_SECRET`, and `SPOTIFY_REDIRECT_URI` are no
longer used by the device app. Existing browser-cookie connections are not
silently reassigned to a patient: reconnect once in the companion app after the
upgrade. No refresh tokens are sent to devices or included in settings snapshots.

## Home Assistant

Balena can optionally run a local Home Assistant OS VM with Supervisor, the app/add-on store, and a native UI
button. See [the opt-in installation](electron/balena/HOME-ASSISTANT.md).
It is disabled by default and separate from the hosted integration below.

The "Zuhause" app reads and controls a fixed Home Assistant entity allowlist
through the Express server. Configure `HOME_ASSISTANT_URL`, a dedicated
server-only `HOME_ASSISTANT_TOKEN`, and comma-separated
`HOME_ASSISTANT_ENTITIES`. Supported entities are lights, scenes, covers,
sensors, binary sensors, and alerts; sensors are read-only. The server maps every
visible action to a fixed Home Assistant service and rejects arbitrary entity
IDs, services, URLs, locks, and alarm controls.

Allowlisted `alert.*` entities are also checked globally every ten seconds,
even while the "Zuhause" app is closed. An alert in state `on` opens a large
warning on the device. The acknowledgement button only calls the fixed Home
Assistant service `alert.turn_off`; the device does not decide whether the
underlying problem is resolved. State `off` remains visible as a compact
"confirmed but still active" notice until Home Assistant changes the alert to
`idle`.

The tile is disabled by default. After configuring the deployment, enable it
per patient under **Apps → Hauptmenü** in the companion app. The device polls
the allowlisted state every 15 seconds and also refreshes immediately after an
action.

## Musizieren

The device app provides piano, glockenspiel, and drums through the browser's
Web Audio API. It works as a standalone main-menu app and as a shared activity
during an active video call. Either participant may start the activity; both
choose and play their own instrument while the call video remains visible.
Allowlisted note events travel over the call's existing ordered WebRTC data
channel and are synthesized locally on both sides, so no additional audio
stream, backend route, or port is needed.

## YouTube

Enable YouTube Data API v3 in Google Cloud and set the server-only
`YOUTUBE_API_KEY` on the companion API or enter it in the local Companion App.
The browser calls the paired-device
companion endpoint directly for playlist videos and search, while neither the
browser nor the device deployment receives the Google key. Set
`COMPANION_API_URL` (or the companion WebSocket URL) to a browser-reachable
companion origin and allow the device app origin through the companion API's
CORS allowlist. Configure the patient's playlists at
`/<organization>/apps/youtube` in the companion app.

### Planned: remote YouTube preferences (not implemented)

Future caregiver settings in the companion app should include preferred
language, subtitles (enabled/disabled and preferred subtitle language), and
country/region for YouTube. Clarify whether “language” means interface/search
language or preferred spoken audio before implementation. Country/region is a
YouTube preference, not device GPS tracking.

Persist these preferences with the patient's YouTube settings and deliver them
through the existing companion settings synchronization. Before implementation,
verify which preferences the YouTube search and embedded player APIs actually
support; show unsupported or unavailable audio/subtitle options honestly rather
than promising that every video can honor them.

## Companion synchronization

Pairing supplies the device-scoped credential used by the shared
`/v1/companion/ws/sync` connection. REST remains the source of truth: when the
companion app saves patient settings, the socket applies the new snapshot
immediately and RTK Query also polls `/api/device-pairing/me` as a fallback.
The same connection reports transient device state back to the companion app.
Set `COMPANION_API_URL` to the public companion API origin;
`COMPANION_DEVICE_SOCKET_URL` is only needed as an explicit socket override.
`MEMO_API_URL` may point at a different internal origin, otherwise the server
reuses `COMPANION_API_URL`.

Transient state includes `audioOutput`, a bounded list of discovered or known
Bluetooth devices and their paired, connected, and active status. The
allowlisted `audio.output.scan`, `audio.output.select`, and
`audio.output.disconnect` commands are acknowledged only after the Raspberry
Pi operation completes; device addresses are validated before they reach the
native bridge.

Personal appointments are part of this patient settings snapshot. The device
calendar polls as a fallback and displays the last valid synchronized data when
offline. A global scheduler checks due reminders even while another app is open;
acknowledgements are stored locally per patient and remain separate from
medication-intake status.

Proactive check-ins and recurring daily routines use the same snapshot and a
global scheduler. The last patient-matching plan, acknowledgements, snoozes, and
pending responses remain available offline. Pending responses are uploaded when
connectivity returns; active medication intake and urgent notifications keep
priority over routine prompts.

Activation, movement, and biography content is synchronized per patient as
part of the same settings snapshot. Each app provides a large-format guided
flow with step navigation and built-in starter content for offline use. Movement
sessions always display the configured safety note and a stop warning.

Public ICS appointments are merged into the same bounded device snapshot after
server-side patient filtering. They can include recurring and all-day events,
but external alarm and description fields are intentionally ignored and never
become local reminders.

The companion Apps page at `/<organization>/apps/scenarios` uses this socket
to send the allowlisted `scenario.start` command. The device acknowledges the
command and reports bounded scenario status and detection diagnostics in the
transient `state.scenario` snapshot.

## Pairing multiple devices

Each Chrome profile keeps its own persistent AvatarMediKi pairing identity.
Consequently, regular Chrome and the OMAT kiosk profile can be registered as
separate devices in the same organisation and assigned to different patients.
The profile must retain its site data; clearing the OMAT site data creates a
new, unpaired device identity.

See the repository [README](../README.md) for Balena, Dokploy, and Coolify deployment instructions.

## Ganganalyse

Unter **Bewegung → Ganganalyse** steht eine experimentelle lokale Auswertung mit
nur einer RGB-Kamera bereit. Die Companion-App kann sie unter **Apps → Bewegung**
vorbereiten, starten, beenden und Messberichte herunterladen. Bedienung,
Qualitätsgrenzen und der Unterschied zwischen geschätztem Schrittrhythmus und
manueller Streckenzeit stehen in [docs/ganganalyse.md](docs/ganganalyse.md).

## Kamera und Dokumente

Kameramann-Steuerung während Videoanrufen, „Lesen & Lupe“ und „Scannen“ sind
in [Kamera und Dokumente](docs/kamera-und-dokumente.md) beschrieben. Companion
bietet die gespeicherten Scans unter Apps → Dokumente & Scans an.

## Fotoalbum

The existing `/menu/photos` route and `photos` menu ID now open the family
mailbox. Existing photos, videos and home-screen texts remain in their original
storage. The companion app provides the mailbox at `/<organization>/apps/photos`
and shows the latest three entries on its dashboard, with a direct send action.
Voice recordings can be previewed, discarded or sent; recording stops after
three minutes and uploads share the existing organization storage quota.

The paired device reads `/devices/mailbox`. Images are acknowledged when the
current image loads visibly, texts after the last text page is shown, and audio
or video when playback starts. The companion label “Am Gerät geöffnet” describes
that event, not proof that somebody read or listened to the whole message.
Acknowledgements are scoped to the paired patient and retain the first server
timestamp. The dashboard refreshes the status every 30 seconds. Background
prefetch and companion previews never acknowledge an entry.

The normal mailbox shows newest messages first; automatic slideshows retain the
configured media order. Voice messages require explicit playback and cannot be
selected for automatic display on the device home screen. Deploy the companion
API and device app together for the new mailbox endpoints.


### Leistungsdaten in der Companion-Gerätediagnose

Die Electron-Shell liefert CPU-Auslastung (Differenz der CPU-Zeiten seit der
letzten Abfrage), Kernzahl, RAM, Festplattenbelegung, CPU-/SoC-Temperatur und
Systemlaufzeit über die bestehende native Diagnoseschnittstelle. Die Device-App
überträgt diese Werte alle 30 Sekunden mit dem Live-Gerätestatus.

Unter Balena stammen CPU und RAM vom Gerät; Linux `MemAvailable` berücksichtigt
wiederverwendbaren Cache. Die Festplattenwerte beziehen sich auf die persistente
Datenpartition `/data`, nicht auf das Container-Image. Ohne Balena wird das
Root-Dateisystem des Benutzerverzeichnisses gemessen. Fehlende Sensoren und nicht
unterstützte Browser/ältere Shells zeigen „Nicht verfügbar“. Es werden keine
Leistungsdaten des gehosteten Express-Servers als Gerätewerte verwendet.

Für die Anzeige müssen Companion-Web-App, gehostete Device-App und die native
Electron-Shell auf dem Gerät aktualisiert sein. Es sind keine neuen
Umgebungsvariablen oder API-Schlüssel erforderlich.

### Telefonanrufe in der Videochat-App

Die gemeinsame Kontaktauswahl unterscheidet **Telefonanruf** (Festnetz/Mobilfunk)
und **Videoanruf** (Companion). Telefonanrufe verwenden nur Mikrofon und
Lautsprecher; das Kontaktbild bleibt sichtbar. Eingehende Telefonanrufe erscheinen
auch außerhalb der Kontaktauswahl im vorhandenen Dialog mit Annehmen/Ablehnen.
Weitere Video-Teilnehmer können nur einem Videoanruf hinzugefügt werden.

Die Betreuungsperson hinterlegt in den Anruf-Einstellungen der Companion App
Telefonkontakte im internationalen Format (`+49…`) und die zugeordnete
Twilio-Rufnummer. Ausgehend sind ausschließlich freigegebene Kontakte erreichbar.
Unbekannte eingehende Anrufer sind nur bei entsprechender Freigabe erlaubt.
Die DeviceApp muss gekoppelt und im Browser/Kiosk geöffnet sein; Mikrofonzugriff
und HTTPS (lokal auch localhost) müssen verfügbar sein.

Die serverseitige Einrichtung steht in der
[Companion-API-Dokumentation](../companion/packages/api/README.md#twilio-phone-calls).
`TWILIO_TWIML_APP_SID` gehört mit den übrigen Twilio-Zugangsdaten in die Umgebung
der **Companion API**; Änderungen erfordern deren Neustart bzw. Deployment.
Die DeviceApp bezieht kurzlebige Tokens über ihren same-origin Express-Proxy.
Twilio-Geheimnisse gehören nicht in Browser-Einstellungen.

Nach vorübergehenden Fehlern wird die Registrierung alle 15 Sekunden und bei
Rückkehr der Netzwerkverbindung erneut versucht. Tokens werden vor Ablauf
erneuert; parallele Anrufstarts erzeugen keine zweite Registrierung.

Gezielte Tests ohne Telefonkosten:

```bash
npx tsx --test src/components/VideoCall/phoneDeviceSession.test.ts src/components/VideoCall/videoCallSettings.test.ts
```

Für den Live-Test einen freigegebenen Telefonkontakt anrufen, beidseitiges Audio
und Auflegen prüfen. Anschließend vom Telefon die Twilio-Nummer anrufen und
Annehmen, Ablehnen sowie die Erreichbarkeit nach einer Netzwerkunterbrechung prüfen.

### Optionales GPT-6 Astra

GPT-6 Astra kann pro Analysefunktion serverseitig aktiviert werden. Die bisherigen
Modelle bleiben Standard. Konfiguration und Rückwechsel: [Astra-Option](docs/astra-option.md).


### Standardmenü und Anleitung

Ohne gespeicherte App-Auswahl zeigt das Hauptmenü Wetter, Radio, Musizieren,
Fotoalbum, Anrufen, YouTube (Kachel „Filme“), Nachrichten und Anleitung.
Gespeicherte Sichtbarkeit und Reihenfolge haben Vorrang. Die neue Anleitung wird
bei bestehenden Auswahlen zunächst ausgeblendet und kann in der Companion App
hinzugefügt werden. Native WhatsApp-/Home-Assistant-Unterstützung aktiviert keine
zusätzliche Kachel automatisch.

Die Anleitung unter `/menu/guide` erklärt die Bedienung in fünf kurzen Schritten.
Die Illustrationen und ihre ImageGen-Prompts liegen in `public/guide/`.
Für das Vorlesen benötigt der Server einen OpenAI-Schlüssel und eine
gültige Gerätekopplung. Es werden nur feste Anleitungstexte gesprochen; Modell und
Stimme sind `gpt-4o-mini-tts` und `marin`, unabhängig von Bewegungscoach-Einstellungen.

### Steuerung aus Home Assistant

Die Electron-Geräte-App bietet eine optionale, authentifizierte lokale API für
Radio, App-Lautstärke, Navigation, Helligkeit und Spotify. Statusabfragen und ein
Ereignisstrom melden App-Wechsel und Medienzustände zurück. Sie verwendet die Aktionen des
Sprachassistenten. [Einrichtung und fertige HA-Konfiguration](docs/home-assistant/README.md).

### Cellular fallback on Balena

The kiosk automatically provisions supported, unlocked SIM modems and keeps
Wi-Fi preferred over cellular for IPv4 and IPv6. Configuration persists on the
host; `CELLULAR_FALLBACK=0` disables automatic management. Carrier exceptions and
hardware acceptance are described in [cellular setup](electron/balena/CELLULAR.md).

### Remote Wi-Fi from the companion app

In the companion app, open the patient's **Gerätediagnose → WLAN aus der Ferne ändern**.
The paired Linux device must be online via its existing Wi-Fi, Ethernet or cellular
connection. Search for networks at the device or enter an SSID (including hidden
networks), choose security, enter the password and connect. WPA/WPA2 Personal,
WPA3 Personal, open and OWE networks are supported. Enterprise authentication and
captive portal sign-in remain local setup flows.

This feature requires coordinated deployment of the companion API, companion web,
hosted device app and the Electron/Balena image. Old shells advertise no remote
Wi-Fi capability, so the companion displays an update message. The hosted server
never runs nmcli. Commands use the existing authenticated companion sync socket
with organization/patient scoping. Credentials are transient command payloads;
they are not put in MongoDB, Redux settings, acknowledgement caches or browser
storage. NetworkManager stores the successful connection on the device.

Before changing Wi-Fi, the native shell creates a 120-second NetworkManager
checkpoint covering Wi-Fi adapters only. It creates a separate non-autoconnecting
candidate, activates it, and requests the kiosk origin's HTTPS `/healthz` using a
source address belonging to that candidate. A SIM/Ethernet-only successful request
cannot validate the candidate. Failure deletes the candidate and rolls back;
the host timer also rolls back if the shell exits before confirmation. Previously
saved profiles remain. Candidate route metrics are 600 (cellular fallback is 700).
The kiosk origin must serve HTTPS `/healthz` with status 200 for remote verification.
A successful change enables autoconnect on the new profile with priority 100.

Result acknowledgements contain no credentials and are replayed after socket
reconnection within the same renderer session. A full renderer restart can lose
the acknowledgement: the companion then reports an unconfirmed result rather
than success. Check live network diagnostics before retrying. No credentials or
commands are queued for offline devices. A powered-off device or one with no
working uplink still requires someone on site.

Rollback implementation follows the [NetworkManager checkpoint API](https://networkmanager.dev/docs/api/latest/gdbus-org.freedesktop.NetworkManager.html).

The companion's **Mobilfunk / SIM** card reports cellular standby independently
of the preferred route. Linux diagnostics retain all active modem connections and
perform a small TLS-verified request to the kiosk origin's HTTPS `/healthz`, bound
with `SO_BINDTODEVICE` to the modem's actual `IpInterface` (not its `cdc-wdm` control
port). Results are cached for five minutes and the check time is shown. No payload
or credential is transmitted. A failed/unsupported check, stale telemetry, offline
device or older shell is never labelled “Als Ersatz bereit”. “Nicht verbunden”
means no active modem connection, not necessarily an absent SIM. This checks
reachability of the device app, not the entire internet or available data allowance.

### Intake observation without an ANABOX trigger

The companion intake checkbox **Ohne ANABOX smart als Auslöser arbeiten** saves
`intakeDetection.withoutAnaboxTrigger` (default `false`). It applies only to the
ANABOX schedule, not Puck or simulated tests. The connected medication plan still
supplies times and medication names; device assignment, event polling and cup
removal timestamps are not required in this mode. Calendar/user API access is
still required. Existing settings keep their previous behavior.

From `scheduledAt` until `scheduledAt + timeoutMinutes`, the device samples for
YOLO at up to 5 FPS in batches of ten. A bounded rolling buffer and the strongest
pose sequence retain up to 30 seconds before and 50 seconds after the best event.
Slow inference drops stale queued frames; it never builds an unbounded backlog.
YOLO alone does not confirm intake. At the deadline the final partial batch is
completed, the selected sequence is verified once, and uncertain/error results
use the existing patient question. ANABOX signals cannot shorten this window.
Optional saved frames/MediaPipe previews cover the selected sequence only.

An atomic `verificationStartedAt` reservation in the companion API prevents a
second verification run for the same occurrence across device reloads or multiple
devices. A lost/incomplete reserved run leads to a question, not a paid retry.
The verifier uses the ordinary model, image preparation and completion limit,
at most two calls and a combined image allowance of at most three first-pass
budgets (default: 12 then at most 15 images). No OpenAI calls are made by the
continuous YOLO collector. This is a configured resource bound, not a claim that
actual invoices for two different recordings have identical token usage.

### Reusable intake background capture

The companion intake page can request a background exposure on one assigned device, independently of medication detection or ANABOX. Defaults are 150 seconds and 30 frames (one sample at seconds 5, 10, …, 150). Duration is configurable from 5–600 seconds and frame count from 1–120, with at least one second between samples. These values are stored with the device's capture request. The UI exposes status, progress, cancellation, the saved JPEG, and download.

`useIntakeBackground` polls authenticated `/api/proxy/devices/intake-background` metadata every 15 seconds while idle and every three seconds during a request. It samples directly to small JPEGs (at most 500 pixels wide) and performs no YOLO, MediaPipe or DeepAI calls. A worker averages the images with a floating-point accumulator and rounds only once. Missing time slots are skipped, never caught up in bursts. If averaging fails, the last readable frame is the fallback and is reported as a single-frame result. Camera ownership is shared with the intake flow; optional background work blocks automatic app reload while active.

The companion API stores a single reusable background per patient and device, scoped to the assigned organization. Only a successful, validated JPEG replaces the prior image. Cancelled, expired and superseded requests cannot upload a replacement. The device fetches the JPEG once per version and reuses it for future intake/test previews. Current frame dimensions determine overlay scaling; an incompatible aspect ratio falls back to the recording background. Camera position changes require a new manual background. Existing reports keep their original background.

Tests: API `intakeBackground.test.ts` and `intakeBackgroundFlow.test.ts`, web `intakeBackgroundCapture.test.tsx`, and device `generateIntakePreviews.test.ts`. Physical-camera cadence still depends on the browser/device remaining awake; interrupted or partial captures are visible in the UI.

### Saving individual intake frames

The Companion intake setting `intakeDetection.saveAllFrames` (off by default) stores
all sampled frames from the observation window, including the retained pre-roll,
as resized JPEGs. It also enables previews when exposure/MediaPipe are disabled.
It takes precedence over the saved/averaged background for new runs and camera tests.
The “Skelettbilder” gallery and animation show each frame's own image, with a shared
“Skelett-Overlay anzeigen” toggle and individual JPG downloads. Existing reports
continue to use their shared exposure. MediaPipe remains an independent opt-in.

Encoding runs after analysis without blocking the result or conversation. Images
are at most 500 × 1000 pixels; each is reduced further as needed to fit a shared
5 MB encoded-image budget (including the first-frame compatibility background).
Overlay coordinates use each JPEG's actual size. The API validates each JPEG and
limits overlay metadata separately to 3 MB. The upload requires the winning run's
`generatePreviews` and `saveAllFrames` flags. If local storage is full, optional image
retries stay in memory while results and transcripts are still persisted locally.
