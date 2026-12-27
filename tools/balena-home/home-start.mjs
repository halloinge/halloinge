// Runs in the API container before the application's environment is read.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoClient } from 'mongodb';

if (process.env.OMAT_UNIVERSAL === '1') (await import('./connection.mjs')).init();

const wizard = existsSync(new URL('./local-setup.mjs', import.meta.url));
const identity = '/var/lib/omat/keys.json';
const login = '/run/db-login/password';
const code = '/run/enrol/code';
const key = () => randomBytes(32).toString('hex');
function writePrivate(path, value) {
  writeFileSync(path + '.tmp', value, { mode: 0o600, flush: true });
  renameSync(path + '.tmp', path);
}
function checked(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) {
    throw new Error('Invalid local credentials. Restore the original volumes.');
  }
  return value;
}

rmSync(code, { force: true });
while (!existsSync(login)) await sleep(1000);
const password = checked(readFileSync(login, 'utf8').trim());
process.env.MONGODB_URL = `mongodb://companion:${password}@mongo:27017/companion?authSource=companion`;

// Balena starts dependencies in order but does not wait for Mongo's init scripts.
const mongo = new MongoClient(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 3000 });
for (;;) {
  try {
    await mongo.connect();
    break;
  } catch (error) {
    if (error.code === 18) throw new Error('Database credentials do not match. Check the mounted volumes.');
    await sleep(2000);
  }
}
try {
  const installation = mongo.db().collection('omatHome');
  const initialized = await installation.findOne({ _id: 'identity' });
  if (!existsSync(identity)) {
    if (initialized) throw new Error('Missing device identity. Restore the identity volume.');
    writePrivate(identity, JSON.stringify({ auth: key(), calendar: key(), id: key(), providers: key(), spotify: key() }));
  }
  const keys = JSON.parse(readFileSync(identity, 'utf8'));
  if (initialized && initialized.id !== keys.id) throw new Error('Device identity does not match the database.');
  if (!initialized) await installation.insertOne({ _id: 'identity', id: checked(keys.id) });
  // Upgrade existing installations without changing their auth or calendar keys.
  if (!Object.hasOwn(keys, 'providers')) {
    if (await mongo.db().collection('providerKeys').findOne({}, { projection: { _id: 1 } })) {
      throw Error('Missing provider key. Restore the original identity volume.');
    }
    keys.providers = key();
    writePrivate(identity, JSON.stringify(keys));
  }
  // Spotify refresh tokens need their own stable secret across app updates.
  if (!process.env.SPOTIFY_CONNECTION_ENCRYPTION_KEY?.trim()) {
    if (!Object.hasOwn(keys, 'spotify')) {
      if (await mongo.db().collection('spotifyconnections').findOne({ refreshCipher: { $exists: true } }, { projection: { _id: 1 } })) {
        throw Error('Missing Spotify encryption key. Restore the original key.');
      }
      keys.spotify = key();
      writePrivate(identity, JSON.stringify(keys));
    }
    process.env.SPOTIFY_CONNECTION_ENCRYPTION_KEY = checked(keys.spotify);
  }
  const { startProviderKeys } = await import('./src/providerKeys/store.ts');
  startProviderKeys({
    key: Buffer.from(checked(keys.providers), 'hex'), directory: '/run/omat-providers',
    ownerId: wizard ? () => {
      const file = '/var/lib/omat/onboarding.json';
      if (!existsSync(file)) return;
      const state = JSON.parse(readFileSync(file, 'utf8'));
      return state.completed ? state.ownerId : undefined;
    } : undefined,
  });
  process.env.BETTER_AUTH_SECRET = checked(keys.auth);
  process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY = checked(keys.calendar);
} finally {
  await mongo.close();
}

// Only the API can decide whether registration is still open. Rotate on restart.
// Never place this code in a URL, log, public runtime setting or the phone QR.
process.env.BETTER_AUTH_SETUP_TOKEN = randomBytes(16).toString('hex');
async function watchRegistration() {
  for (;;) {
    await sleep(2500, undefined, { ref: false });
    try {
      const result = await fetch('http://127.0.0.1:3000/v1/session/config', { signal: AbortSignal.timeout(3000) });
      if (!result.ok) continue;
      const config = await result.json();
      if (!config.setup) {
        rmSync(code, { force: true });
        delete process.env.BETTER_AUTH_SETUP_TOKEN;
        return;
      }
      if (!existsSync(code)) writePrivate(code, process.env.BETTER_AUTH_SETUP_TOKEN);
    } catch {
      // The server can still be starting.
    }
  }
}
if (wizard) {
  await (await import('./local-setup.mjs')).startLocalSetup();
} else {
  void watchRegistration();
}
await import('./src/index.ts');
