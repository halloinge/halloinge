import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Types } from 'mongoose';
import auth from '../auth/middleware.js';
import { database } from '../auth/directory.js';

const endpoint = z.object({
  platform: z.enum(['ios', 'android']),
  token: z.string().min(20).max(4096).regex(/^[A-Za-z0-9_:.-]+$/),
}).strict();

type Installation = z.infer<typeof endpoint> & {
  _id: string;
  owner: string;
  expiresAt: Date;
};

function installations() {
  return database().collection<Installation>('mobilePush');
}

function firebaseCredentials() {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail,
    FIREBASE_PRIVATE_KEY_BASE64: encoded, FIREBASE_PRIVATE_KEY: raw } = process.env;
  const privateKey = encoded ? Buffer.from(encoded, 'base64').toString('utf8') : raw?.replace(/\\n/g, '\n');
  return projectId && clientEmail && privateKey ? { projectId, clientEmail, privateKey } : undefined;
}

export const mobilePush = Router();
mobilePush.use(auth(), rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }));
mobilePush.all('/', async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const account = req.auth;
  const key = account?.sessionId;
  if (account?.type !== 'session' || !account.sub || typeof key !== 'string' || !account.exp) {
    return res.sendStatus(403);
  }
  const scope = { _id: key, owner: account.sub };
  try {
    if (req.method === 'GET') {
      const current = await installations().findOne(scope, { projection: { _id: 1 } });
      return res.json({ available: !!firebaseCredentials(), enabled: !!current });
    }
    if (req.method === 'DELETE') {
      await installations().deleteOne(scope);
      return res.status(204).end();
    }
    if (req.method !== 'PUT') return res.sendStatus(405);
    const parsed = endpoint.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    if (!firebaseCredentials()) return res.sendStatus(503);
    const { token, platform } = parsed.data;
    const expiresAt = new Date(account.exp * 1000);
    // One session per installation, one installation per session. Never accept
    // account identifiers or token lifetimes from a client.
    await installations().deleteMany({ token, _id: { $ne: key } });
    await installations().replaceOne(scope, { ...scope, token, platform, expiresAt }, { upsert: true });
    return res.status(204).end();
  } catch {
    // A Mongo duplicate-key error may contain a private device token.
    return res.sendStatus(503);
  }
});

export function callbackMessage(token: string) {
  return {
    token,
    notification: { title: 'Hallo Inge', body: 'Eine neue Anfrage wartet in der App.' },
    data: { url: '/', type: 'callback' },
    android: { ttl: 300000 },
    apns: { headers: { 'apns-expiration': String(Math.floor(Date.now() / 1000) + 300) } },
  };
}

async function deliver(token: string) {
  const options = firebaseCredentials();
  if (!options) return;
  const { cert, getApps, initializeApp } = await import('firebase-admin/app');
  const { getMessaging } = await import('firebase-admin/messaging');
  const app = getApps().find(item => item.name === 'companion-push') ??
    initializeApp({ credential: cert(options) }, 'companion-push');
  await getMessaging(app).send(callbackMessage(token));
}

export async function notifyContacts(owners: string[], send = deliver) {
  if (!owners.length || (send === deliver && !firebaseCredentials())) return;
  const rows = await installations().find({
    owner: { $in: owners }, expiresAt: { $gt: new Date() },
  }).toArray();
  if (!rows.length) return;
  // Revoked or expired sessions must not receive even a generic alert.
  const ids = rows.filter(row => Types.ObjectId.isValid(row._id)).map(row => new Types.ObjectId(row._id));
  const live = await database().collection('authSessions')
    .find({ _id: { $in: ids }, expiresAt: { $gt: new Date() } }, { projection: { _id: 1 } }).toArray();
  const active = new Set(live.map(row => String(row._id)));
  await Promise.allSettled(rows.map(async ({ token, _id }) => {
    if (!active.has(_id)) return;
    try {
      await send(token);
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        await installations().deleteOne({ _id, token });
      }
    }
  }));
}
