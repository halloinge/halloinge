import { canManageProviderKeys, recordSetupOwner } from '../providerKeys/store.js';
import { closeSessionSockets } from './sockets.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware, getOAuthState } from 'better-auth/api';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { bearer, genericOAuth, twoFactor } from 'better-auth/plugins';
import { getSessionCookie } from 'better-auth/cookies';
import { toNodeHandler, fromNodeHeaders } from 'better-auth/node';
import type { Express } from 'express';
import { database, identity, rolesClaim } from './directory.js';
import { imageManagementConfigured } from '../marketplace/runner.js';

export function optionalLogins(env = process.env) {
  function credentials(label: string, id?: string, secret?: string) {
    if (!id && !secret) return undefined;
    if (!id?.trim() || !secret?.trim()) throw new Error('Incomplete ' + label + ' login configuration');
    return { clientId: id.trim(), clientSecret: secret.trim(), disableImplicitSignUp: true };
  }
  const google = credentials('Google', env.COMPANION_GOOGLE_CLIENT_ID, env.COMPANION_GOOGLE_CLIENT_SECRET);
  const apple = credentials('Apple', env.COMPANION_APPLE_CLIENT_ID, env.COMPANION_APPLE_CLIENT_SECRET);
  return { ...(google && { google }), ...(apple && { apple }) };
}

export function authConfiguration(env = process.env) {
  const baseURL = new URL(env.BETTER_AUTH_URL || '');
  if (
    baseURL.href !== baseURL.origin + '/' ||
    (baseURL.protocol !== 'https:' &&
      !(
        env.NODE_ENV !== 'production' &&
        baseURL.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(baseURL.hostname)
      ))
  ) {
    throw new Error('BETTER_AUTH_URL must be an HTTPS origin');
  }
  if (
    !env.BETTER_AUTH_SECRET ||
    env.BETTER_AUTH_SECRET.length < 32 ||
    (env.BETTER_AUTH_SETUP_TOKEN &&
      (env.BETTER_AUTH_SETUP_TOKEN.length < 32 || env.BETTER_AUTH_SETUP_TOKEN === env.BETTER_AUTH_SECRET))
  ) {
    throw new Error('Use independent authentication secrets of at least 32 characters');
  }
  const { OIDC_ISSUER: issuer, OIDC_CLIENT_ID: clientId, OIDC_CLIENT_SECRET: clientSecret } = env;
  let provider;
  if (issuer || clientId || clientSecret) {
    if (!issuer || !clientId || !clientSecret) throw new Error('Incomplete OIDC configuration');
    const url = new URL(issuer);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('Invalid OIDC issuer');
    }
    // Changing realms must never repurpose an existing provider's subjects.
    const providerId = 'oidc-' + createHash('sha256').update(issuer).digest('hex').slice(0, 16);
    provider = {
      providerId,
      clientId,
      clientSecret,
      discoveryUrl: issuer.replace(/\/$/, '') + '/.well-known/openid-configuration',
      scopes: ['openid', 'email', 'profile'],
      pkce: true,
      requireIdTokenVerification: true,
      requireEmailVerification: true,
    };
  }
  return { baseURL: baseURL.origin, secret: env.BETTER_AUTH_SECRET, provider };
}

const digest = (value: string) => createHash('sha256').update(value).digest();

function setupCode(code: string) {
  const setup = process.env.BETTER_AUTH_SETUP_TOKEN;
  return !!setup && timingSafeEqual(digest(code), digest(setup));
}

// Never expose installation secrets or accept a redirect supplied by the browser.
function deviceOrigin() {
  const raw = process.env.SELF_HOST_DEVICE_URL;
  const url = raw && URL.parse(raw);
  if (!url || url.origin !== raw ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1')) ||
    !process.env.CORS_WHITELIST?.split(',').some(origin => origin.trim() === raw)) return undefined;
  return raw;
}

async function setupPending() {
  if (!process.env.BETTER_AUTH_SETUP_TOKEN || !deviceOrigin()) return false;
  const db = database();
  const options = { projection: { _id: 1 } };
  if (await db.collection<{ _id: string }>('authSetup').findOne({ _id: 'bootstrap' }, options)) return false;
  for (const name of ['authUsers', 'users', 'companionIdentities']) {
    if (await db.collection(name).findOne({}, options)) return false;
  }
  return true;
}

async function allowRegistration(code: string, email: string) {
  const db = database();
  if (!code || !email) return false;
  if (setupCode(code)) {
    if (process.env.SELF_HOST_DEVICE_URL) return setupPending();
    return !(await db.collection('authUsers').findOne({}, { projection: { _id: 1 } }));
  }
  if (/^[\w-]{43}$/.test(code)) {
    return Boolean(
      await db.collection('authEnrollments').findOne({
        email: email.toLowerCase(),
        digest: digest(code).toString('hex'),
        expiresAt: { $gt: new Date() },
      }),
    );
  }
  return validInvitation(code, email);
}

async function validInvitation(code: unknown, email: string) {
  if (typeof code !== 'string' || !/^[\w-]{64}$/.test(code)) return false;
  const invite = await database().collection('users').findOne(
    {
      status: 'invited',
      inviteCode: code,
      owner: { $exists: false },
    },
    { projection: { email: 1 } },
  );
  return invite?.email?.toLowerCase() === email.toLowerCase();
}

async function provisionFirstOperator(userId: string) {
  if (process.env.OMAT_RUNNER_BOOTSTRAP_ADMIN !== 'true' || !imageManagementConfigured()) return;
  const db = database();
  // An existing directory, legacy membership or concurrent signup is not a fresh installation.
  const projection = { _id: 1 };
  if (await db.collection('authUsers').countDocuments({}, { limit: 2 }) !== 1 ||
    await db.collection('users').findOne({}, { projection }) ||
    await db.collection('companionIdentities').findOne({}, { projection })) return;
  await db.collection('companionIdentities').insertOne({
    userId, owner: 'local:' + userId, roles: ['runner-admin'],
  });
}

export function createIdentityService() {
  const { provider, ...options } = authConfiguration();
  const socialProviders = optionalLogins();
  return betterAuth({
    ...options,
    basePath: '/v1/auth',
    appName: 'Hallo Inge',
    database: mongodbAdapter(database(), { transaction: false }),
    socialProviders,
    trustedOrigins: [
      ...(process.env.CORS_WHITELIST ?? '').split(',').map(o => o.trim()).filter(Boolean),
      ...(socialProviders.apple ? ['https://appleid.apple.com'] : []),
    ],
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    user: {
      modelName: 'authUsers',
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          const { sub } = await identity(user.id);
          await database().collection('tokens').deleteMany({ owner: sub });
          await database().collection('mobilePush').deleteMany({ owner: sub });
        },
        afterDelete: async (user) => {
          await database().collection('companionIdentities').deleteOne({ userId: user.id });
        },
      },
    },
    account: {
      modelName: 'authAccounts',
      accountLinking: { enabled: false },
      encryptOAuthTokens: true,
    },
    session: { modelName: 'authSessions', expiresIn: 60 * 60 * 12, disableSessionRefresh: true },
    verification: { modelName: 'authVerifications' },
    rateLimit: { enabled: process.env.NODE_ENV === 'production' },
    databaseHooks: {
      session: {
        delete: { after: async (session) => {
          closeSessionSockets(session.id);
          await database().collection<{ _id: string }>('mobilePush').deleteOne({ _id: session.id });
        } },
      },
      user: {
        create: {
          before: async (user, ctx) => {
            if (ctx?.path !== '/sign-up/email' && Object.keys(socialProviders).length &&
                !(provider && ctx?.params?.id === provider.providerId)) {
              // An OAuth redirect does not confer membership. Bind *new* social
              // identities to a verified address and a live invitation. Existing
              // accounts continue to use their original provider.
              const state = await getOAuthState();
              if (!user.emailVerified || !await validInvitation(state?.invitationCode, user.email)) {
                throw new APIError('FORBIDDEN', { message: 'A matching invitation is required' });
              }
              return;
            }
            if (ctx?.path !== '/sign-up/email' || !setupCode(ctx.headers?.get('x-registration-code') ?? '')) return;
            // Claim once after password validation, before inserting the user.
            // The unique key serializes simultaneous requests even on standalone Mongo.
            const claim = await database()
              .collection<{ _id: string }>('authSetup')
              .updateOne({ _id: 'bootstrap' }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
            if (!claim.upsertedCount) throw new APIError('FORBIDDEN', { message: 'Setup already completed' });
          },
          after: async (created, ctx) => {
            if (ctx?.path !== '/sign-up/email') return;
            const code = ctx.headers?.get('x-registration-code') ?? '';
            if (setupCode(code)) {
              await recordSetupOwner(created.id);
              return provisionFirstOperator(created.id);
            }
            if (!/^[\w-]{43}$/.test(code)) return;
            const grant = await database()
              .collection('authEnrollments')
              .findOneAndDelete({
                email: created.email.toLowerCase(),
                digest: digest(code).toString('hex'),
                expiresAt: { $gt: new Date() },
              });
            if (!grant) throw new APIError('FORBIDDEN', { message: 'Enrollment expired' });
            await database().collection('companionIdentities').insertOne({
              userId: created.id,
              owner: grant.owner,
              roles: grant.roles,
            });
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-up/email') return;
        const code = ctx.headers?.get('x-registration-code') ?? '';
        if (!(await allowRegistration(code, ctx.body.email))) {
          throw new APIError('FORBIDDEN', { message: 'A valid invitation or setup code is required' });
        }
      }),
    },
    plugins: [
      bearer({ requireSignature: true }),
      twoFactor({ issuer: 'AvatarMediKi', twoFactorTable: 'authTwoFactors' }),
      ...(provider ? [genericOAuth({ config: [provider] })] : []),
    ],
  });
}

let instance: ReturnType<typeof createIdentityService> | undefined;
export const authService = () => (instance ??= createIdentityService());

export async function initializeAuth(service = authService()) {
  const { socialProviders } = await service.$context;
  const { provider } = authConfiguration();
  if (provider && socialProviders.find((p) => p.id === provider.providerId)?.issuer !== process.env.OIDC_ISSUER) {
    throw new Error('OIDC discovery returned an unexpected issuer');
  }
}

export function mountAuth(app: Express) {
  app.get('/v1/session/config', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      provider: authConfiguration().provider?.providerId ?? null,
      logins: Object.keys(optionalLogins()),
      ...(await setupPending() && { setup: true }),
    });
  });
  // Only a trusted browser origin can exchange its HttpOnly cookie for the
  // signed bearer required by the existing REST and WebSocket clients.
  app.post('/v1/session', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.get('x-companion') !== 'web' || req.headers.authorization) return res.sendStatus(403);
    const headers = fromNodeHeaders(req.headers);
    const token = getSessionCookie(headers);
    const session = token && (await authService().api.getSession({ headers }));
    if (!session) return res.sendStatus(401);
    const {
      user,
      session: { expiresAt },
    } = session;
    const { sub, roles } = await identity(user.id);
    const local = await database()
      .collection('authAccounts')
      .findOne({ providerId: 'credential', accountId: user.id }, { projection: { _id: 1 } });
    res.json({
      localAccount: Boolean(local),
      ...(await canManageProviderKeys(user.id) && { manageProviderKeys: true }),
      deviceOrigin: deviceOrigin(),
      iceServers: process.env.WEBRTC_ICE_SERVERS || undefined,
      token,
      expiresAt,
      openHealthPreview: Boolean(process.env.OPENHEALTH_FHIR_BASE_URL),
      user: {
        sub,
        name: user.name,
        email: user.email,
        email_verified: user.emailVerified,
        [rolesClaim]: roles,
        twoFactorEnabled: user.twoFactorEnabled === true,
      },
    });
  });
  app.all('/v1/auth/*path', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    // Express has already resolved the client using the configured proxy hops.
    // Better Auth rejects ambiguous chains and otherwise shares one rate limit.
    req.headers['x-forwarded-for'] = req.ip;
    await toNodeHandler(authService())(req, res);
  });
}
