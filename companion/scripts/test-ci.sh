#!/usr/bin/env bash
set -euo pipefail

# The full repository also tests protocol and hardware parity with the device app.
if [[ -f ../deviceapp/package.json ]]; then
  exec yarn test
fi

# The standalone companion repository has no sibling device app sources.
echo 'Companion-only checkout. Device parity suites require the full repository.'
yarn workspace @halloinge/helpers test
yarn workspace @avatarmediki/companion-api test \
  --exclude tests/unit/intakeBackground.test.ts \
  --exclude tests/unit/intakeBackgroundFlow.test.ts \
  --exclude tests/unit/intakeDeviceFlow.test.ts \
  --exclude tests/unit/intakeDiagnostics.test.ts \
  --exclude tests/unit/intakeMediaPipe.test.ts \
  --exclude tests/unit/mainMenuApps.test.ts
yarn workspace @avatarmediki/companion-web test \
  --exclude tests/unit/gameParity.test.ts \
  --exclude tests/unit/mobileHardware.test.tsx \
  --exclude tests/unit/smsInbox.test.tsx
