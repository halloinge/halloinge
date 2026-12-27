// Run the same in-process bootstrap as the appliance. Only the two Vite
// listeners can reach the respective socket in this private temp directory.
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { startProviderKeys } from '../../../companion/packages/api/src/providerKeys/store.ts';
import { createServer } from 'node:http';
import { createSetup } from './local-setup.mjs';
import { normalize, selectedRelay, standard } from './connection.mjs';

startProviderKeys({
  key: randomBytes(32), directory: process.cwd(),
  ownerId: () => {
    if (!existsSync('onboarding.json')) return;
    const state = JSON.parse(readFileSync('onboarding.json', 'utf8'));
    return state.completed ? state.ownerId : undefined;
  },
});
await import('../../../companion/packages/api/src/index.ts');
const origin = process.env.BETTER_AUTH_URL;
let base = '', previous = '';
const relays = new Set();
const connection = {
  settings: () => ({ base, previous, origin, standard, relays: [...relays], preview: true }),
  configure(input) {
    const target = selectedRelay(input);
    if (target !== 'local') {
      if ((!relays.has(target) || input.code) && normalize(input.code) !== 'TESTTESTTESTTEST') {
        throw Error('Verwende den Testcode TEST-TEST-TEST-TEST.');
      }
      relays.add(target);
      previous = target;
    }
    base = target;
    return { base };
  },
};
const handler = createSetup({
  origin, kiosk: process.env.SELF_HOST_DEVICE_URL, file: 'onboarding.json',
  apiBase: 'http://127.0.0.1:3212/v1/', connection, setupToken: process.env.BETTER_AUTH_SETUP_TOKEN,
  profile: () => import('../../../companion/packages/api/src/devices/homeProfile.ts'),
});
for (const local of [false, true]) {
  createServer(handler(local)).listen(local ? 'kiosk.sock' : 'phone.sock');
}
