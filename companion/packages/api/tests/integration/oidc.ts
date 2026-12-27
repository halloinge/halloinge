import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { expect, vi } from 'vitest';
import { authConfiguration, createIdentityService, initializeAuth } from '../../src/auth/session.js';

export async function checkOidc(base: string) {
  const issuer = 'https://login.example.invalid/realms/test';
  vi.stubEnv('COMPANION_GOOGLE_CLIENT_ID', 'companion-google');
  vi.stubEnv('COMPANION_GOOGLE_CLIENT_SECRET', 'synthetic-only');
  vi.stubEnv('COMPANION_APPLE_CLIENT_ID', 'companion-apple');
  vi.stubEnv('COMPANION_APPLE_CLIENT_SECRET', 'synthetic-only');
  vi.stubEnv('OIDC_ISSUER', issuer);
  vi.stubEnv('OIDC_CLIENT_ID', 'companion-test');
  vi.stubEnv('OIDC_CLIENT_SECRET', 'synthetic-only');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let nonce = '';
  const claims = { sub: 'oidc-subject', name: 'Test', email: 'oidc@example.invalid', email_verified: true };
  const discovery = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === 'https://www.googleapis.com/oauth2/v3/certs' || url === 'https://appleid.apple.com/auth/keys') {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'local', alg: 'RS256', use: 'sig' }] });
    }
    if (url === 'https://oauth2.googleapis.com/token' || url === 'https://appleid.apple.com/auth/token') {
      const google = url.includes('googleapis');
      const name = google ? 'google' : 'apple';
      const idToken = jwt.sign({ ...claims, sub: 'synthetic-' + name, email: name + '@example.invalid', nonce }, privateKey, {
        issuer: google ? 'https://accounts.google.com' : 'https://appleid.apple.com',
        audience: 'companion-' + name, keyid: 'local', algorithm: 'RS256', expiresIn: 300,
      });
      return Response.json({ access_token: 'synthetic', token_type: 'Bearer', id_token: idToken, expires_in: 300 });
    }
    if (url === issuer + '/keys') {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'local', alg: 'RS256' }] });
    }
    if (url === issuer + '/userinfo') return Response.json(claims);
    if (url === issuer + '/token') {
      const idToken = jwt.sign({ ...claims, nonce }, privateKey, {
        issuer,
        audience: 'companion-test',
        keyid: 'local',
        algorithm: 'RS256',
        expiresIn: 60,
      });
      return Response.json({ access_token: 'synthetic', token_type: 'Bearer', id_token: idToken, expires_in: 60 });
    }
    if (url !== issuer + '/.well-known/openid-configuration') throw new Error('Unexpected request');
    return Response.json({
      issuer,
      id_token_signing_alg_values_supported: ['RS256'],
      authorization_endpoint: issuer + '/authorize',
      token_endpoint: issuer + '/token',
      userinfo_endpoint: issuer + '/userinfo',
      jwks_uri: issuer + '/keys',
    });
  });
  try {
    const service = createIdentityService();
    await initializeAuth(service);
    const provider = authConfiguration().provider!.providerId;
    const response = await service.handler(
      new Request(base + 'auth/sign-in/social', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: new URL(base).origin },
        body: JSON.stringify({ provider, callbackURL: new URL(base).origin + '/login', disableRedirect: true }),
      }),
    );
    expect(response.status).toBe(200);
    const redirect = new URL((await response.json()).url);
    expect(redirect.origin + redirect.pathname).toBe(issuer + '/authorize');
    expect(redirect.searchParams.get('redirect_uri')).toBe(base + 'auth/callback/' + provider);
    expect(redirect.searchParams.get('code_challenge_method')).toBe('S256');
    expect(redirect.searchParams.get('scope')?.split(' ')).toContain('openid');
    for (const key of ['nonce', 'state', 'code_challenge']) expect(redirect.searchParams.get(key)).toBeTruthy();
    expect(redirect.href).not.toContain('synthetic-only');
    nonce = redirect.searchParams.get('nonce')!;
    const callback = new URL(redirect.searchParams.get('redirect_uri')!);
    callback.searchParams.set('state', redirect.searchParams.get('state')!);
    callback.searchParams.set('code', 'synthetic');
    callback.searchParams.set('iss', issuer);
    const cookie = (response: Response) =>
      response.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ');
    const result = await service.handler(new Request(callback, { headers: { cookie: cookie(response) } }));
    expect(result.headers.get('location')).toBe(new URL(base).origin + '/login');
    const session = await service.api.getSession({ headers: new Headers({ cookie: cookie(result) }) });
    expect(session?.user.email).toBe(claims.email);
    expect(session?.user.emailVerified).toBe(true);

    const { database } = await import('../../src/auth/directory.js');
    for (const social of ['apple', 'google']) {
      const invitationCode = social === 'apple' ? 'a'.repeat(64) : 'g'.repeat(64);
      const email = social + '@example.invalid';
      const invited = await database().collection('users').insertOne({ status: 'invited', inviteCode: invitationCode, email });
      const login = async (invite: string) => {
        const response = await service.handler(new Request(base + 'auth/sign-in/social', {
          method: 'POST', headers: { 'content-type': 'application/json', origin: new URL(base).origin },
          body: JSON.stringify({ provider: social, callbackURL: new URL(base).origin + '/login',
            disableRedirect: true, requestSignUp: true, additionalData: { invitationCode: invite } }),
        }));
        expect(response.status).toBe(200);
        const url = new URL((await response.json()).url);
        expect(url.origin).toBe(social === 'apple' ? 'https://appleid.apple.com' : 'https://accounts.google.com');
        expect(url.href).not.toContain('synthetic-only');
        expect(url.href).not.toContain(invite);
        nonce = url.searchParams.get('nonce')!;
        const callback = new URL(url.searchParams.get('redirect_uri')!);
        expect(callback.href).toBe(base + 'auth/callback/' + social);
        const values = new URLSearchParams({ state: url.searchParams.get('state')!, code: 'synthetic' });
        if (social === 'apple') {
          const post = await service.handler(new Request(callback, {
            method: 'POST', headers: { origin: url.origin }, body: values,
          }));
          expect(post.headers.get('location')).toBeTruthy();
          callback.href = post.headers.get('location')!;
        } else callback.search = values.toString();
        const result = await service.handler(new Request(callback, { headers: { cookie: cookie(response) } }));
        return service.api.getSession({ headers: new Headers({ cookie: cookie(result) }) });
      };
      expect(await login('x'.repeat(64))).toBeNull();
      expect((await login(invitationCode))?.user.email).toBe(email);
      await database().collection('users').deleteOne({ _id: invited.insertedId });
    }
  } finally {
    discovery.mockRestore();
    vi.unstubAllEnvs();
  }
}
