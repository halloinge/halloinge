import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmodSync, rmSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { join } from 'node:path';
import { database } from '../auth/directory.js';

export const providers = ['openai', 'openweathermap', 'youtube', 'elevenlabs'] as const;
export type Provider = (typeof providers)[number];
const variables = {
  openai: 'OPENAI_API_KEY', openweathermap: 'OPENWEATHERMAP_API_KEY',
  youtube: 'YOUTUBE_API_KEY', elevenlabs: 'ELEVENLABS_API_KEY',
};
const credentialVariables = {
  spotify: { clientId: 'SPOTIFY_CLIENT_ID', clientSecret: 'SPOTIFY_CLIENT_SECRET' },
  twilio: {
    accountSid: 'TWILIO_ACCOUNT_SID', apiKeySid: 'TWILIO_API_KEY_SID', apiKeySecret: 'TWILIO_API_KEY_SECRET',
    authToken: 'TWILIO_AUTH_TOKEN', twimlAppSid: 'TWILIO_TWIML_APP_SID',
  },
};
export type Group = keyof typeof credentialVariables;
type Credentials<G extends Group> = Record<keyof typeof credentialVariables[G], string>;

type Entry = { _id: Provider | Group; ciphertext: string; iv: string; tag: string };
const entries = () => database().collection<Entry>('providerKeys');
type Installation = {
  key: Buffer;
  directory: string;
  // The kiosk wizard records the Better Auth user id after the phone is approved.
  ownerId?: () => string | undefined;
};
let installation: Installation | undefined;

export async function canManageProviderKeys(userId: string) {
  if (!installation || !userId) return false;
  if (installation.ownerId) return installation.ownerId() === userId;
  // Classic home images use the one-time setup code without the kiosk wizard.
  const owner = await database().collection<{ _id: string; ownerId?: string }>('authSetup')
    .findOne({ _id: 'bootstrap', ownerId: userId });
  return Boolean(owner);
}

export async function recordSetupOwner(userId: string) {
  if (!installation || installation.ownerId) return;
  await database().collection<{ _id: string; ownerId?: string }>('authSetup').updateOne(
    { _id: 'bootstrap', ownerId: { $exists: false } }, { $set: { ownerId: userId } },
  );
}

// Only the device server and API mount this directory. Neither socket is
// registered on a TCP listener, the gateway or the public Express router.
function deviceEnvironment(directory: string, provider: Provider): Promise<string> {
  return new Promise((resolve, reject) => {
    get({
      socketPath: join(directory, 'device.sock'), path: '/' + provider,
      agent: false, signal: AbortSignal.timeout(2000),
    }, response => {
      let value = '';
      response.setEncoding('utf8').on('data', chunk => { value += chunk; });
      response.on('error', reject);
      response.on('end', () => response.statusCode === 200 ? resolve(value) : reject(Error('Device unavailable')));
    }).on('error', reject);
  });
}

async function environment(provider: Provider) {
  const local = process.env[variables[provider]]?.trim();
  if (local || !installation || (provider !== 'openai' && provider !== 'openweathermap')) return local || '';
  // Fail closed on an unavailable device. Never overwrite an unknown override.
  return deviceEnvironment(installation.directory, provider);
}

async function storedKey(provider: Provider | Group) {
  if (!installation) return '';
  const row = await entries().findOne({ _id: provider });
  if (!row) return '';
  const cipher = createDecipheriv('aes-256-gcm', installation.key, Buffer.from(row.iv, 'base64'));
  cipher.setAAD(Buffer.from(provider));
  cipher.setAuthTag(Buffer.from(row.tag, 'base64'));
  return Buffer.concat([cipher.update(Buffer.from(row.ciphertext, 'base64')), cipher.final()]).toString('utf8');
}

export async function providerKey(provider: Provider): Promise<string> {
  return (await environment(provider)) || storedKey(provider);
}

export async function keySource(provider: Provider) {
  try {
    if (await environment(provider)) return 'environment';
    return await storedKey(provider) ? 'saved' : 'missing';
  } catch {
    return 'unavailable';
  }
}

export async function changeKey(provider: Provider, value: string | null) {
  if (!installation || await environment(provider)) return false;
  return writeKey(provider, value);
}

async function writeKey(provider: Provider | Group, value: string | null) {
  if (!installation) return false;
  if (value === null) {
    await entries().deleteOne({ _id: provider });
  } else {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', installation.key, iv);
    cipher.setAAD(Buffer.from(provider));
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    await entries().replaceOne({ _id: provider }, {
      ciphertext: ciphertext.toString('base64'),
      iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
    }, { upsert: true });
  }
  return true;
}

// Store each service atomically. Only store the supplied fields, never copy
// operator credentials into the database or include them in a status response.
function groupEnvironment(id: Group) {
  const values: Record<string, string> = {};
  const locked: string[] = [];
  for (const [field, variable] of Object.entries(credentialVariables[id])) {
    values[field] = process.env[variable]?.trim() || '';
    if (values[field]) locked.push(field);
  }
  return { values, locked, complete: Object.values(values).every(Boolean) };
}

async function resolveGroup(id: Group) {
  const env = groupEnvironment(id);
  const saved = env.complete ? '' : await storedKey(id);
  if (saved) {
    const data = JSON.parse(saved);
    for (const field of Object.keys(env.values)) env.values[field] ||= data[field] || '';
  }
  return { ...env, saved: Boolean(saved) };
}

export async function providerCredentials<G extends Group>(id: G): Promise<Credentials<G>> {
  return (await resolveGroup(id)).values as Credentials<G>;
}

function publicUrl(value: string) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return '';
    return value;
  } catch {
    return '';
  }
}

function homeOrigin() {
  const base = installation && publicUrl(process.env.BETTER_AUTH_URL?.trim() || '');
  return base ? new URL(base).origin : '';
}

export function spotifyRedirectUri() {
  const origin = homeOrigin();
  const value = process.env.SPOTIFY_REDIRECT_URI?.trim() || (origin && origin + '/v1/apps/spotify/callback');
  if (!publicUrl(value)) return '';
  const url = new URL(value);
  if (url.protocol !== 'https:' && !['127.0.0.1', '[::1]'].includes(url.hostname)) return '';
  return url.pathname.endsWith('/apps/spotify/callback') ? value : '';
}

export function twilioWebhookBaseUrl() {
  return publicUrl((process.env.TWILIO_WEBHOOK_BASE_URL?.trim() || homeOrigin()).replace(/\/+$/, ''));
}

export async function groupStatus(id: Group) {
  const urls = id === 'spotify' ? { redirectUri: spotifyRedirectUri() } : { webhookBaseUrl: twilioWebhookBaseUrl() };
  try {
    const { values, locked, complete, saved } = await resolveGroup(id);
    const source = complete ? 'environment' : Object.values(values).every(Boolean) ? 'saved'
      : locked.length || saved ? 'partial' : 'missing';
    return { id, source, locked, saved, ...urls };
  } catch {
    return { id, source: 'unavailable' };
  }
}

export async function groupCommand(id: Group, action: 'test' | 'save' | 'remove', draft?: Record<string, string>) {
  const { values, complete, locked } = groupEnvironment(id);
  if (action === 'test' && !draft) return { credentials: await providerCredentials(id) };
  if (!installation || complete || locked.some(field => draft?.[field] !== undefined)) return { error: 409 };
  if (action === 'remove') {
    await writeKey(id, null);
  } else {
    if (!draft || Object.keys(values).some(field => !values[field] && !draft[field])) return { error: 400 };
    if (action === 'test') return { credentials: { ...values, ...draft } };
    await writeKey(id, JSON.stringify(draft));
  }
  return { status: await groupStatus(id) };
}

// Only the home bootstrap supplies an installation key. Shared deployments
// never consult the database, even if a collection happens to exist.
export function startProviderKeys(options: Installation) {
  if (options.key.length !== 32) throw Error('Invalid provider encryption key');
  installation = options;
  const path = join(options.directory, 'api.sock');
  rmSync(path, { force: true });
  const server = createServer(async (req, res) => {
    const provider = req.url === '/openai' ? 'openai' : req.url === '/openweathermap' ? 'openweathermap' : null;
    if (req.method !== 'GET' || !provider) return res.writeHead(404).end();
    try {
      // The caller already checked its own environment. Do not query it back.
      const value = process.env[variables[provider]]?.trim() || await storedKey(provider);
      res.setHeader('Cache-Control', 'no-store');
      res.end(value);
    } catch {
      res.writeHead(503).end();
    }
  });
  server.once('close', () => { installation = undefined; });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed api.sock inside the bootstrap's private mount or a temporary test directory
  return server.listen(path, () => chmodSync(path, 0o600));
}
