import { randomUUID } from 'node:crypto';
import { config } from '@internetderdinge/api';
import mongoose from 'mongoose';
import { expect, it, vi } from 'vitest';
import { database, prepareDirectory } from '../../src/auth/directory.js';
import { createIdentityService } from '../../src/auth/session.js';

// Each case gets a separate fresh database on the local session test server.
it.runIf(process.env.RUN_LOCAL_SESSION_TESTS === '1').each([
  'disabled', 'unconfigured', 'legacy', 'linked', 'spent', 'hosted-legacy', 'hosted-linked', 'invalid-device',
])('never bootstraps runner administration when setup is %s', async (scenario) => {
  expect(config.env).toBe('test');
  expect(config.mongoose.url).toMatch(/^mongodb:\/\/127\.0\.0\.1:\d+\/inge-e2e-[a-f0-9]{16}-test$/);
  const uri = config.mongoose.url.replace(/-test$/, '-' + scenario + '-test');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
  try {
    const db = database();
    expect(await db.listCollections().toArray()).toHaveLength(0);
    await prepareDirectory();
    if (scenario.endsWith('legacy')) await db.collection('users').insertOne({ owner: 'auth0|existing' });
    if (scenario.endsWith('linked')) {
      await db.collection('companionIdentities').insertOne({ userId: 'legacy', owner: 'auth0|existing', roles: [] });
    }
    if (scenario === 'spent') await db.collection<{ _id: string }>('authSetup').insertOne({ _id: 'bootstrap' });

    const token = randomUUID();
    const origin = 'http://127.0.0.1:9002';
    vi.stubEnv('BETTER_AUTH_URL', origin);
    vi.stubEnv('CORS_WHITELIST', origin + ',https://device.example.invalid');
    vi.stubEnv('SELF_HOST_DEVICE_URL', scenario.startsWith('hosted-') ? 'https://device.example.invalid'
      : scenario === 'invalid-device' ? 'https://other.invalid' : '');
    vi.stubEnv('BETTER_AUTH_SETUP_TOKEN', token);
    vi.stubEnv('OMAT_RUNNER_URL', 'http://127.0.0.1:8787');
    vi.stubEnv('OMAT_RUNNER_TOKEN', randomUUID());
    vi.stubEnv('OMAT_RUNNER_ADMIN_TOKEN', scenario === 'unconfigured' ? '' : randomUUID());
    vi.stubEnv('OMAT_RUNNER_BOOTSTRAP_ADMIN', scenario === 'disabled' ? 'false' : 'true');
    const auth = createIdentityService();
    const response = await auth.handler(new Request(origin + '/v1/auth/sign-up/email', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-registration-code': token },
      body: JSON.stringify({ email: 'setup@example.invalid', password: randomUUID(), name: 'Test' }),
    }));
    expect(response.status).toBe(scenario === 'spent' || scenario.startsWith('hosted-') || scenario === 'invalid-device' ? 403 : 200);
    expect(await db.collection('companionIdentities').countDocuments({ roles: 'runner-admin' })).toBe(0);
    // The adapter builds missing account and MFA indexes in the background before disconnecting.
    await vi.waitFor(async () => {
      const accounts = await db.collection('authAccounts').listIndexes().toArray();
      expect(accounts.map(index => index.key)).toContainEqual({ userId: 1 });
      const indexes = await db.collection('authTwoFactors').listIndexes().toArray();
      expect(indexes.map(index => index.key)).toEqual(expect.arrayContaining([{ secret: 1 }, { userId: 1 }]));
    }, { timeout: 5000 });
  } finally {
    vi.unstubAllEnvs();
    await mongoose.disconnect();
  }
}, 15_000);
