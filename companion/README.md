# AvatarMediKi Companion

Caretaker-facing companion application for AvatarMediKi. The repository is a
Yarn 1 monorepo with three workspaces.

- `packages/web`: React/Vite companion frontend (port `9200` in development)
- `packages/api`: Express companion API (port `9002` in development)
- `packages/helpers`: shared `@halloinge/helpers` library for the API and web app

The companion manages AvatarMediKi patients, pairs devices, configures device
apps, and displays a connected ANABOX smart medication plan. The companion backend reads the medication plan from the external ANABOX smart API.

Personal appointments are managed independently under **Apps → Calendar**.
Their times use the patient's configured IANA time zone and their complete,
bounded settings snapshot is synchronized only to devices assigned to that
patient. Appointment acknowledgements on a device do not change medication
intake data.

The Calendar settings page also accepts one public HTTPS ICS feed per patient.
To share one source between patients, tag events with an exact `CATEGORIES`
token (or `X-AVATARMEDIKI-KEY`) and configure a different filter key for each
patient. An empty key imports every event. The key only filters events; it is not
a password. Feed URLs are write-only and encrypted at rest, while the device
receives only the bounded, normalized event projection. External descriptions,
attendees, alarms, and URLs are deliberately not synchronized.

## Design system

Open the [companion app catalog](http://localhost:9200/design-system) after starting
the web frontend. It uses `src/ui` and `src/scss/ui.scss` in `packages/web`.
See [design systems and patterns](../docs/designsysteme.md) for examples and the
separate device app catalog.

## Development

Run from `companion/` with Node 24 and Yarn 1.22.22. All install-time
dependencies are public or local workspaces. The web app uses the MIT-licensed
`@tabler/icons-react` package from the public npm registry.

```bash
corepack yarn install --frozen-lockfile --non-interactive
corepack yarn build:helpers
corepack yarn dev:api
corepack yarn dev:web
```

The API requires MongoDB and [Better Auth configuration](../docs/companion-auth.md). OIDC is optional.
Copy `packages/api/.env.example` to `packages/api/.env` and configure the
required environment values.

## ANABOX smart connection

Caretakers open **Apps → Medikationsplan**, enter an API key generated in the
ANABOX smart application, and select the ANABOX when the key covers more than
one device. The companion API:

1. validates the key against `https://api.memo.wirewire.de/v1` using the
   `x-api-key` header;
2. discovers assigned ANABOX smart devices and their patients;
3. encrypts the key with AES-256-GCM before persisting it; and
4. proxies a normalized, read-only medication plan to the companion frontend.

Configure a stable encryption secret in every API deployment:

```bash
ANABOX_MEMO_API_URL=https://api.memo.wirewire.de/v1/
ANABOX_CONNECTION_ENCRYPTION_KEY=<at-least-32-random-characters>
PUBLIC_CALENDAR_ENCRYPTION_KEY=<separate-at-least-32-random-characters>
```

Changing the encryption key makes existing connections unreadable, so rotate it
only with an explicit migration plan. ANABOX API keys are never returned to the
frontend, device API, logs, OpenAPI output, or runtime configuration.
Public calendar feed URLs receive the same write-only treatment and use their
own stable encryption key. Rotating that key requires reconnecting or migrating
all configured feeds.

## Verification

For a clean build supply the public release variables from
[`release-target.ts`](packages/web/release-target.ts) to the build job.
Keep the production target check enabled. From a clean checkout the
following commands check all three workspaces. The optional Puppeteer browser download can be skipped for
these checks. PDF generation still needs Chromium at runtime.

```bash
PUPPETEER_SKIP_DOWNLOAD=true corepack yarn install --frozen-lockfile --non-interactive
corepack yarn lint
corepack yarn build
corepack yarn typecheck
corepack yarn test
```

For a local self-hosted build, use
`COMPANION_SELF_HOST_ORIGIN=https://companion.example.invalid corepack yarn build`.
The build compiles the helpers before the web app. The API runs TypeScript
directly. ESLint 10 uses the shared [flat config](eslint.config.mjs).
Run `corepack yarn lint:fix` for automatic fixes or
`corepack yarn workspace @avatarmediki/companion-web lint` for one workspace.

`yarn test` runs all three Vitest suites. The full suite also
imports code from the sibling `../deviceapp/` directory, which needs its own
`npm ci --legacy-peer-deps`. For standalone checkouts, `bash scripts/test-ci.sh`
runs the same checks except for the nine files that import device code.
The optional session integration test needs a fresh local MongoDB and an
explicitly enabled test environment. The legacy Selenium scenario changes data and runs only via
`yarn test:selenium` against a disposable test instance.

## Home Assistant remote access

**Apps → Home Assistant** can open a paired device’s full Home Assistant UI in
a browser through an optional Dokploy gateway and Balena tunnel service.
See [deployment and access configuration](ha-remote/README.md).
