# Companion browser checks

Run these commands from `companion/` with Yarn 1.

## Local checks with simulated identity

```sh
yarn workspace @avatarmediki/companion-web test:e2e --project=public
yarn workspace @avatarmediki/companion-web test:flows
```

The first command checks the login page and the verification redirect. The
second serves the real UI with a test identity and intercepted local API
requests. Desktop and mobile Chromium exercise calendar edits, patient
switching, refused writes, deletion confirmation, the medication plan,
invitation, manual pairing, MFA and token generation. These fixtures never
send an invitation or contact a real tenant.

## Authenticated local run

Use free local ports. The frontend defaults to 9200 and the API to 9002.
Set `PLAYWRIGHT_LOCAL_FRONTEND_PORT` and `PLAYWRIGHT_LOCAL_API_PORT` to choose
other ports on the loopback interface. With MongoDB and the database tools installed,
the following command starts a temporary local database, uses a synthetic
Better Auth account, runs the Chromium suite, then discards its temporary files.

```sh
yarn workspace @avatarmediki/companion-api node scripts/rehearse-restore.mjs --test-web
```

Alternatively, start a disposable MongoDB on `127.0.0.1:27017` and run the
complete set of browser projects.

```sh
yarn workspace @avatarmediki/companion-web test:e2e:blank-db
```

The runner chooses a random database name per invocation. The shared API adds
`-test` in test mode. The launcher checks the resulting database for existing
collections before starting `../api` in a fresh working directory with a limited
environment. The web and API processes bind to loopback. Existing servers,
previous browser sessions and local backend overrides cannot be reused.
The authenticated setup writes a per-run state file with owner-only access.
Teardown removes it. No screenshots, traces or videos are recorded during login.
Use a disposable local MongoDB instance and discard its data after the run.

For release sign-off repeat sign-in, permission removal and re-login with a
second test account, and verify delivery on the target device. Record the test
build and outcomes without storing credentials, callback URLs or personal data.
