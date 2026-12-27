# AvatarMediKi Companion API

Express/Mongoose backend for the AvatarMediKi companion app. It owns Better Auth sessions, optional OIDC,
authorization, patient and device management, AvatarMediKi device pairing,
app configuration, calls, detection events, and the server-side ANABOX smart
integration.

## Development

Run commands from the companion monorepo root unless noted otherwise:

```bash
corepack yarn install
corepack yarn dev:api
```

The development API listens on port `9002`. Copy `.env.example` to `.env` and
provide MongoDB, [Better Auth settings](../../../docs/companion-auth.md), and any optional integrations required by the
features you use.

## Provider keys on a local device

The [home stack](../../../tools/balena-home/README.md#externe-dienste)
enables installation-wide OpenAI, OpenWeatherMap, YouTube, ElevenLabs, Spotify and Twilio credentials.
Only the original owner's Companion App session can use `/v1/provider-keys`.
GET returns sources, locked field names and public callback URLs only.
POST accepts `test`, `save` or `remove`. Use `key` for a single key. For
Spotify and Twilio send `credentials` with all fields that are not locked.
Nonempty server environment values take precedence per field. Replacing a
group writes just the supplied fields in one encrypted record.
The local API defaults to the Companion App origin for callbacks and manages a
separate Spotify token encryption key on its persistent identity volume.
The private Unix sockets are separate from the public Express routes.
Hosted multi-tenant deployments continue to use their environment exclusively.

## Reconnect an existing device

`POST /devices/:deviceId/reconnect` accepts `pairingId` and `pairingSecret` from
the device's new QR code. It requires caretaker management permission and access
to the target device's organization. The last authenticated API contact must be
more than ten minutes old. The route approves pairing for the existing device,
preserving its ID, name, organization and patient assignment. Opening or
cancelling the companion UI does not call this endpoint.

The old credential remains valid until the device exchanges the approved QR
session. Exchange atomically checks that the previous credential still matches
and has not been used within ten minutes, then rotates it. A browser profile
identity retained on the credential prevents duplicate normal pairing after
local browser storage was lost. Codes for another registered device are rejected.

## ANABOX smart

The companion API accepts an ANABOX smart API key from an authenticated
caretaker, loads the organizations and users accessible to that key, and only
creates a connection after the caretaker selects both. It stores only an
AES-256-GCM encrypted form of the key. The browser receives a normalized,
read-only medication plan and never calls the Memo API directly.

Required production settings:

```bash
COMPANION_APP_URL=https://omat.wirewire.de
ANABOX_MEMO_API_URL=https://api.memo.wirewire.de/v1/
ANABOX_CONNECTION_ENCRYPTION_KEY=<stable-random-secret-of-at-least-32-characters>
PUBLIC_CALENDAR_ENCRYPTION_KEY=<separate-stable-random-secret-of-at-least-32-characters>
```

Do not rotate `ANABOX_CONNECTION_ENCRYPTION_KEY` without migrating or
reconnecting stored ANABOX connections.

Intake monitoring requests the last 24 hours of Memo device events without a
type filter so either `alarm` or `CaseTrigger` can confirm a removal. After
24 hours of silence Memo can return HTTP 200 with only the assigned ANABOX
device. This can also indicate an upstream event outage. The API still returns
the calendar and sets `anaboxEventsAvailable` to `false`. It infers no removal
from the missing history and still honors explicit Memo `intake.time` values.
The next poll retries the event query. A valid list, including an empty one,
sets the flag to `true`. Bypassing the trigger omits the flag. HTTP errors,
explicit failures and malformed responses still fail the poll.

Legacy removals use `EventMessage.off`;
sensor removals use `EventType: "CaseTrigger"`, `CaseStatus: 0`, and `CaseNumber`
(1–28). `CaseStatus: 1` means reinsertion and never triggers observation.
Both sources use `EventTimestamp`, the existing tray mapping, and the configured
intake window; duplicate signals retain the earliest removal for each dose.
Sensor reporting requires `proxy_enable=1` and `proxy_report=1` on the dispenser.
This integration does not change its AWS settings, alarms, or LEDs.

Public iCalendar feed URLs are write-only and AES-256-GCM encrypted. Do not
rotate `PUBLIC_CALENDAR_ENCRYPTION_KEY` without reconnecting or migrating every
stored public calendar connection.

## Organization usage budgets

The organization settings expose daily and monthly cost limits in EUR and
usage grouped by provider and model. AI requests and Twilio phone calls share
the same organization limit. Every supported provider call first creates an
atomic budget reservation. Successful calls replace that reservation with the
actual usage and a cost snapshot; failed or expired calls release it. OpenAI,
Gemini, and Twilio always appear in the report.

Provider prices currently expressed in USD are converted with a deliberately
configured snapshot rate:

```bash
AI_USD_TO_EUR_RATE=<approved-current-rate>
```

If omitted, the conservative fallback is `1` EUR per USD. The applied rate and
pricing metadata are stored on every usage event, so historical totals remain
reproducible when prices or exchange rates change.

## Twilio phone calls

Twilio Programmable Voice adds incoming and outgoing PSTN calls to the device
call directory. Outgoing destinations are resolved exclusively from the
patient's phone-contact allowlist; the browser never submits an arbitrary
phone number. Incoming calls are routed from the configured Twilio number to
the paired AvatarMediKi. Unknown callers are rejected unless a caretaker
explicitly enables them in the patient's call settings.

Create a TwiML App and set its Voice request URL to:

```text
POST https://<api-origin>/v1/telephony/twilio/outgoing
```

Set every Twilio phone number's incoming Voice webhook to:

```text
POST https://<api-origin>/v1/telephony/twilio/incoming
```

Configure the server-side credentials and exact public origin:

```bash
TWILIO_ACCOUNT_SID=AC...
TWILIO_API_KEY_SID=SK...
TWILIO_API_KEY_SECRET=...
TWILIO_AUTH_TOKEN=...
TWILIO_TWIML_APP_SID=AP...
TWILIO_WEBHOOK_BASE_URL=https://<api-origin>
TWILIO_VALIDATE_WEBHOOKS=true
```

Before either call direction is connected, the maximum configured duration is
reserved against the organization's daily and monthly budget. TwiML also
enforces that duration. At completion, the reservation is replaced by the two
Twilio Call-resource prices (browser/client leg plus PSTN leg). If Twilio has
not published the final prices yet, a tariff estimate is stored. A persistent,
idempotent background reconciliation later replaces it with both final leg
prices, including after an API restart. The configured monthly phone-number
rental is added once per number and calendar month.

The defaults in `.env.example` are price snapshots. Keep them aligned with the
Twilio country price list and set `AI_USD_TO_EUR_RATE` to the approved
accounting rate. Credentials and the Twilio Auth Token must never be exposed to
the device or companion browser.

## Public iCalendar feeds

Authenticated caretakers can connect one public HTTPS ICS feed per patient via
the dedicated `/apps/:patientId/calendar/public-feed` routes. The normal Apps
response, paired-device settings, and WebSocket messages never contain the
source URL. The server validates and pins public IPv4 DNS targets, checks every
redirect, bounds download time and size, filters exact `CATEGORIES` or
`X-AVATARMEDIKI-KEY` tokens, and serves devices only the cached projection.
Public events carry no imported alarm or description and therefore do not
schedule device reminders.

## FHIR R4 integration

The API exposes a read-only FHIR R4 endpoint at `/v1/fhir/R4`. Its public
conformance resources do not contain patient data:

```text
GET /v1/fhir/R4/metadata
GET /v1/fhir/R4/StructureDefinition/avatarmediki-detection-observation
GET /v1/fhir/R4/CodeSystem/avatarmediki-clinical-codes
```

Clinical reads use the same OAuth bearer or `X-API-Key` authentication as the
companion API and remain scoped to organizations and, for self-service users,
to the user's own patient record:

```text
GET /v1/fhir/R4/Patient/{id}
GET /v1/fhir/R4/Patient?identifier=<system>|<value>
GET /v1/fhir/R4/Organization/{id}
GET /v1/fhir/R4/Device/{id}
GET /v1/fhir/R4/Observation?patient=Patient/{id}&code=<system>|<code>&date=ge2026-01-01
GET /v1/fhir/R4/Observation/{id}
GET /v1/fhir/R4/Provenance?target=Observation/{id}
```

Only medication-intake and fall detections are exported. The observation is
explicitly a device-generated assessment, not a diagnosis and not a
`MedicationAdministration`. Evidence images, raw AI results, and debug data
are never included. Successful clinical reads are recorded in the append-only
`fhirAuditEvents` collection.

Additional patient identifiers can be configured in the existing patient
`meta` object and organization identifiers in the organization `meta` object:

```json
{
  "fhirIdentifiers": [
    {
      "system": "https://operator.example/sid/patient",
      "value": "P-4711"
    }
  ]
}
```

Set `FHIR_PUBLIC_BASE_URL` to the externally reachable base URL so generated
canonical links are correct. The optional outbound client in
`src/fhir/fhir.client.ts` supports read, search, transaction bundles, static
bearer tokens, and SMART Backend Services using `private_key_jwt`. Configure it
with the `FHIR_UPSTREAM_*` variables documented in `.env.example`; do not put
KIS or SMART credentials in the companion web app or on the device.

`detectionExportTransactionBundle` creates an idempotent `PUT` transaction for
an `Observation` plus its `Provenance`. The integration adapter must supply the
patient, device, and optional organization references assigned by the upstream
FHIR server. No background export is enabled merely by setting credentials;
operator-specific consent, identifier mapping, and retry policy must be wired
deliberately.

## Proactive check-ins and daily routines

Daily routines are stored in the patient Apps settings snapshot and delivered
to paired devices through `GET /devices/me` and the existing settings-change
WebSocket invalidation. Authenticated devices submit responses to
`POST /devices/daily-routine-responses`; retries are idempotent per patient,
routine, and local occurrence date. Authorized caretakers read the bounded
response history at `GET /apps/:patientId/daily-routine-responses`.

## Guided wellbeing content

Activation prompts, gentle movement exercises, and biography conversations are
stored in the same patient Apps document. Updates are validated as bounded,
step-based content and appear in authenticated paired-device settings. When a
patient has no custom entries, the API supplies a safe built-in starter set for
each app.

## App marketplace

The internal `/v1/marketplace` router uses the existing Companion API and MongoDB.
Each installation belongs to one organization, patient and app ID. The server
creates a unique index on those fields during startup. The catalog ships with
the server. Only a package matching a catalog release after validation is marked
as a catalog install. Private imports contain declarative cards or a checklist.
Interactive apps require a [signed GitHub release](../../../docs/community-apps.md).
Each client renders them on explicit opening in a sandboxed frame with a Worker.
For optional backends, configure the private [Docker runner](../../../tools/omat-runner/README.md)
with `OMAT_RUNNER_URL` and `OMAT_RUNNER_TOKEN` on the API. For optional UI management, provision
a distinct `OMAT_RUNNER_ADMIN_TOKEN` on both services and persistent storage on the runner.
Neither token is sent to clients. Managing images requires an interactive session with app
management rights for the selected person and a global `admin` or `runner-admin` directory role.

Both the [Linux rootless stack](../../../docker-compose.rootless.yml) and the
[privileged worker stack for dedicated VMs](../../../docker-compose.selfhost.yml) enable
`OMAT_RUNNER_BOOTSTRAP_ADMIN=true` by default. A standalone API can opt in before first signup.
The account registered with `BETTER_AUTH_SETUP_TOKEN` then receives only `runner-admin`.
This requires a configured runner URL and separate job and admin credentials. The account
must still manage the selected person's group to approve images in the app store.
Remove the setup token after registration. The one-time claim persists across restarts.
Invitations, OIDC, migrated accounts and installations with existing users or identity
bindings do not receive this automatic grant. Enabling this later does not change existing
accounts or restore a revoked role.

The [Dokploy setup](../../../docs/dokploy.md) sets `SELF_HOST_DEVICE_URL` to an exact allowed
device origin. In this mode `GET /v1/session/config` reports `setup: true` only for an unclaimed
empty installation with a configured setup code. Registration requires that code even when
the assistant is visible. The session returns the validated device origin for pairing and
optional browser-visible `WEBRTC_ICE_SERVERS` settings. Keep all private credentials out of these fields.

To provision `runner-admin` for an existing account, run `node scripts/runner-admin.mjs grant <authUsers._id>`
with the API's `MONGODB_URL`. Use `revoke` to remove that role. The global `admin` role is independent.

| Route below `/v1/marketplace` | Access and effect |
| --- | --- |
| `GET /patients/:patientId` | An interactive Companion session receives the catalog, visible installations, `canManage` and `canManageImages`. Patient and self-service accounts can access only their own record. |
| `GET /patients/:patientId/runner/images` | Operators can list the runner-wide `images` and read-only `staticImages`. |
| `POST /patients/:patientId/runner/approve` | Operators submit the reviewed `github` proof and exact `image`. The API reloads the signed release, matches the image and rechecks authorization before granting access. The subsequent installation prepares the image. |
| `POST /patients/:patientId/runner/revoke` | Operators submit `image` to block that digest across all installations on the runner, preserving app state. |
| `POST /patients/:patientId/github/preview` | Administrators submit `repository` and an optional `tag`. Returns the verified package, a `github` object containing repository, tag, digest and fingerprint, and `backendAvailable`. |
| `POST /patients/:patientId/:appId/invoke` and `POST /device/:appId/invoke` | The current surface needs `backend.invoke`. Send `installationId`, `digest` and `payload`. Only the result goes to the frame. |
| `PUT /patients/:patientId/:appId` | A group or system administrator confirms an SDK 1 `package` or the previously approved `github` object and an explicit `deviceIds` array. An empty array grants no devices. A higher version of the same type and source preserves existing data and activation state. |
| `PATCH /patients/:patientId/:appId` | Administrators set `enabled`, replace `deviceIds` or do both. Each ID must identify a paired device assigned to this person. |
| `DELETE /patients/:patientId/:appId` | Administrators permanently remove the installation, grants and items. Disabling preserves data. |
| `POST /patients/:patientId/:appId/actions` | Authorized Companion members can add or check off items in an enabled checklist. |
| `GET /device` | The current device credential and patient assignment determine which enabled, explicitly granted apps the device receives. |
| `POST /device/:appId/actions` | A paired device can only add items. Include the current `installationId` to prevent queued changes from crossing a reassignment or reinstall. |

Send `items.add` with a trimmed `title` of up to 160 characters and an
`operationId` such as a UUID. Reuse that ID on retries by the same actor.
Lists have a hard limit of 500 items. Send `items.setDone` with the item
`id`, a boolean `done` and its latest `expectedRevision`. Both actions use the
`action` field. A successful write returns `{}`. Refetch after writes and
revision conflicts (HTTP 409). App data stays out of settings broadcasts.

## Verification

From `packages/api`:

```bash
corepack yarn test:unit
corepack yarn test:rest
corepack yarn test:contract
```

Use `test:contract:update` only when an intentional route or schema change
requires committing a new OpenAPI baseline.

Run the bootstrap, identity and session checks on a disposable MongoDB on the loopback
interface. The tests use random local database names and retain the synthetic records.

```bash
MONGODB_URL="mongodb://127.0.0.1:27017/inge-e2e-$(openssl rand -hex 8)" \
  RUN_LOCAL_SESSION_TESTS=1 corepack yarn test tests/integration/runnerBootstrap.test.ts tests/integration/deviceSession.test.ts
```

To exercise the marketplace with real authentication and persistence, point the
following command at a fresh disposable MongoDB on the loopback interface.
The integration test writes synthetic records and leaves them in its test database.

```bash
MONGODB_URL="mongodb://127.0.0.1:27017/inge-marketplace-$(openssl rand -hex 8)" \
  RUN_LOCAL_MARKETPLACE_TESTS=1 corepack yarn test tests/integration/marketplace.test.ts
```

For a round trip through the device Express server, first run `npm run build`
in `deviceapp/` and set `RUN_LOCAL_MARKETPLACE_TESTS=bridge` in the same
command. The test installs the MCP example from `apps/examples/`, adds an
item on the device, marks it complete through the Companion API, and verifies
that revoking the device blocks further reads and writes for this app.

## Deployment

Build `packages/api/Dockerfile` with `companion/` as the Docker context. The
image imports the local `@halloinge/helpers` workspace, so a package-only build
context is insufficient. The image builds from public npm packages without registry
credentials. Inject runtime secrets through the deployment platform.

### Optional GPT-6 Astra

Set `OPENAI_ANALYSIS_MODEL=gpt-6-astra` for legacy video analysis or
`OPENAI_DOCUMENT_MODEL=gpt-6-astra` for document OCR in the API server environment.
Both default to `gpt-4o`; remove the override to switch back. Other model names
are rejected. Astra uses low reasoning and Standard processing; budget estimates
and usage pricing reflect Astra. Voice and transcription models are unaffected.

Patient-specific overrides are available in the companion app under **Apps → KI-Modelle**.
They take precedence over environment defaults and are applied on the next analysis.
Selecting **Servervorgabe (Standard)** restores the environment default.

### API image dependency scope

Build `packages/api/Dockerfile` with `companion/` as the Docker context.
The build copies only the API and shared-helper manifests and restricts the
container's Yarn 1 workspaces to those two packages before installing production
dependencies. The repository manifest and lockfile remain unchanged. Do not copy
the web manifest into this stage: Yarn otherwise installs the companion web's
production dependencies (including fonts, icons and UI libraries) into the API
image. Chromium, FFmpeg and the TypeScript runtime remain available to the API.

## Spotify playlist search

The companion app searches public Spotify playlists through the authenticated
`GET /v1/apps/:patientId/spotify-playlists?q=…&offset=0` endpoint, with the same
patient access checks as the other app settings. Configure `SPOTIFY_CLIENT_ID`
and `SPOTIFY_CLIENT_SECRET` on the companion API at runtime using a Spotify
Developer application. The client secret stays on the server. No personal Spotify
login is required for catalog search; private playlists are not searched.

The integration uses Spotify's client credentials flow, caches the token until
expiry, and fetches ten results per page. Without credentials, the UI explains
that search is unavailable and still allows adding playlist links manually.
Deploy both the companion API and web app to make this feature available.

References: [Spotify search](https://developer.spotify.com/documentation/web-api/reference/search)
and [client credentials](https://developer.spotify.com/documentation/web-api/tutorials/client-credentials-flow).

## YouTube playlist search

The companion app uses `GET /v1/apps/:patientId/youtube-playlists?q=…` with
optional `pageToken` to search public playlists. The route requires the same
patient permissions as the other app settings. It reuses the server-only
`YOUTUBE_API_KEY` and requires YouTube Data API v3 to be enabled in its Google
Cloud project. Deploy both the companion API and web app for this feature.
Search results are cached for three minutes (up to 200 pages), with twelve
results per page. Existing recommendations and manual playlist links remain
available without search configuration. Selected results are persisted through
“Playlists speichern”, using the existing 24-playlist limit.

API reference: [YouTube search.list](https://developers.google.com/youtube/v3/docs/search/list).


## Patient Spotify connection

Caregivers connect/disconnect Spotify in the patient Spotify settings, using
`manageUsers` plus the existing patient/organization access checks. A Premium
account is required for playback. Configure these **only on the companion API**:

```env
SPOTIFY_CLIENT_ID=<Spotify developer application client ID>
SPOTIFY_REDIRECT_URI=https://api.omat.wirewire.de/v1/apps/spotify/callback
SPOTIFY_CONNECTION_ENCRYPTION_KEY=<stable separate random secret, at least 32 characters>
```

Register the exact `SPOTIFY_REDIRECT_URI` in that Spotify application's dashboard.
For local development use `http://127.0.0.1:9002/v1/apps/spotify/callback`.
`SPOTIFY_CLIENT_SECRET` remains needed only for the existing playlist search.
Persist the encryption key across deployments and back it up separately from the
database; rotating it requires migration or reconnection of existing accounts.
MongoDB holds encrypted refresh tokens in a separate `SpotifyConnection`
collection, bound cryptographically to patient and organization. Transient OAuth
records expire after ten minutes and callbacks are single-use, browser-bound and
PKCE-protected. Do not log query strings/cookies for `/v1/apps/spotify/authorize`
or `/v1/apps/spotify/callback` in reverse proxies or monitoring.

- `GET/POST/DELETE /v1/apps/:patientId/spotify-connection`: status, begin OAuth, disconnect.
- `GET /v1/devices/spotify/status` and `/token`: authenticated by device key; the
  server derives the patient from the current assignment, never from client input.
- `/token` returns only a short-lived access token. Refresh tokens are never part
  of app settings, device snapshots or browser responses.

A new device assigned to the same patient can use the existing connection. Revoke
or unassign replaced devices. Connection changes are picked up by the device app
within its 15-second status polling interval. Already issued Spotify bearer tokens
remain valid until Spotify expires/revokes them; disconnect prevents issuing new
ones. An expired/revoked refresh token requires reconnection in the companion app.
Browser-cookie connections from older device versions require a one-time
reconnection; they are intentionally not auto-imported into a patient account.
Deploy companion API and web together with the updated device app.
