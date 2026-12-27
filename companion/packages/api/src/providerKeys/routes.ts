import express from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { z } from 'zod';
import { authService } from '../auth/session.js';
import { canManageProviderKeys, changeKey, groupCommand, groupStatus, keySource, providerKey, providers, type Provider } from './store.js';

const key = z.string().trim().min(8).max(512).regex(/^[A-Za-z0-9._~-]+$/);
const provider = z.enum(providers);
const singleCommand = z.discriminatedUnion('action', [
  z.object({ provider, action: z.literal('test'), key: key.optional() }).strict(),
  z.object({ provider, action: z.literal('save'), key }).strict(),
  z.object({ provider, action: z.literal('remove') }).strict(),
]);

const secret = z.string().trim().min(8).max(512).regex(/^[!-~]+$/);
const spotify = z.object({ clientId: key, clientSecret: secret }).strict();
const twilio = z.object({
  accountSid: z.string().trim().regex(/^AC[a-fA-F0-9]{32}$/),
  apiKeySid: z.string().trim().regex(/^SK[a-fA-F0-9]{32}$/),
  twimlAppSid: z.string().trim().regex(/^AP[a-fA-F0-9]{32}$/),
  apiKeySecret: secret, authToken: secret,
}).strict();
const action = z.enum(['save', 'remove', 'test']);
const groupCommandSchema = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('spotify'), action, credentials: spotify.partial().optional() }).strict(),
  z.object({ provider: z.literal('twilio'), action, credentials: twilio.partial().optional() }).strict(),
]);

async function probe(provider: Provider, value: string) {
  const headers = new Headers();
  let url: URL;
  if (provider === 'openai') {
    url = new URL('https://api.openai.com/v1/models');
    headers.set('Authorization', 'Bearer ' + value);
  } else if (provider === 'elevenlabs') {
    url = new URL('https://api.elevenlabs.io/v2/voices?page_size=1');
    headers.set('xi-api-key', value);
  } else if (provider === 'youtube') {
    url = new URL('https://youtube.googleapis.com/youtube/v3/i18nRegions?part=id');
    headers.set('X-Goog-Api-Key', value);
  } else {
    url = new URL('https://api.openweathermap.org/data/2.5/weather?lat=52.52&lon=13.41');
    url.searchParams.set('appid', value);
  }
  return check(url, { headers });
}

function basic(user: string, password: string) {
  return { Authorization: 'Basic ' + Buffer.from(user + ':' + password).toString('base64') };
}

async function probeTwilio(values: z.infer<typeof twilio>) {
  const account = 'https://api.twilio.com/2010-04-01/Accounts/' + values.accountSid;
  const [auth, app] = await Promise.all([
    check(account + '.json', { headers: basic(values.accountSid, values.authToken) }),
    check(account + '/Applications/' + values.twimlAppSid + '.json', {
      headers: basic(values.apiKeySid, values.apiKeySecret),
    }),
  ]);
  return auth === 'ok' ? app : auth;
}

async function check(url: URL | string, options: RequestInit) {
  try {
    const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });
    await response.body?.cancel();
    if (response.ok) return 'ok';
    if ([400, 401, 403, 404].includes(response.status)) return 'denied';
    if (response.status === 429) return 'limit';
  } catch {
    // Upstream errors can include the request URL or a credential.
  }
  return 'unavailable';
}

const router = express.Router();
router.use(async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  // Cookie session only. Device keys, personal API tokens and ordinary group
  // admins cannot change installation-wide billing credentials.
  const origin = req.get('origin');
  if (req.get('x-companion') !== 'web' || req.headers.authorization || req.get('x-api-key') ||
      req.get('x-device-key') || (origin && origin === process.env.SELF_HOST_DEVICE_URL)) {
    return res.sendStatus(403);
  }
  const session = await authService().api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) return res.sendStatus(401);
  if (!await canManageProviderKeys(session.user.id)) return res.sendStatus(403);
  next();
});
router.get('/', async (_req, res) => {
  const services = await Promise.all(providers.map(async id => ({ id, source: await keySource(id) })));
  res.json({ services: [...services, await groupStatus('spotify'), await groupStatus('twilio')] });
});
router.post('/', express.json({ limit: '2kb' }), async (req, res) => {
  const group = groupCommandSchema.safeParse(req.body);
  if (group.success) {
    const { provider, action, credentials } = group.data;
    if (action === 'remove' && credentials) return res.sendStatus(400);
    try {
      const result = await groupCommand(provider, action, credentials);
      if (result.error) return res.sendStatus(result.error);
      if (result.status) return res.json(result.status);
      if (provider === 'twilio') {
        const input = twilio.safeParse(result.credentials);
        if (!input.success) return res.sendStatus(400);
        return res.json({ result: await probeTwilio(input.data) });
      }
      const input = spotify.safeParse(result.credentials);
      if (!input.success) return res.sendStatus(400);
      const { clientId, clientSecret } = input.data;
      return res.json({ result: await check('https://accounts.spotify.com/api/token', {
        method: 'POST', headers: basic(clientId, clientSecret),
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
      }) });
    } catch {
      return res.sendStatus(503);
    }
  }
  const parsed = singleCommand.safeParse(req.body);
  if (!parsed.success) return res.sendStatus(400);
  const input = parsed.data;
  const id = input.provider;
  try {
    if (input.action === 'test') {
      if (input.key) {
        const source = await keySource(id);
        if (source === 'environment') return res.sendStatus(409);
        if (source === 'unavailable') return res.sendStatus(503);
      }
      const value = input.key || await providerKey(id);
      if (!value) return res.sendStatus(400);
      return res.json({ result: await probe(id, value) });
    }
    const saved = input.action === 'save';
    if (!await changeKey(id, saved ? input.key : null)) return res.sendStatus(409);
    res.json({ id, source: saved ? 'saved' : 'missing' });
  } catch {
    res.sendStatus(503);
  }
});
// Malformed JSON errors can contain fragments of the request body.
const fail: express.ErrorRequestHandler = (_error, _req, res, _next) => { res.sendStatus(400); };
router.use(fail);
export default router;
