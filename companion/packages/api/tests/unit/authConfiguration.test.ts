import { expect, it } from 'vitest';
import { authConfiguration, optionalLogins } from '../../src/auth/session.js';

it('only enables explicitly configured social providers and disables implicit registration', () => {
  expect(optionalLogins({})).toEqual({});
  expect(() => optionalLogins({ COMPANION_APPLE_CLIENT_ID: 'web' })).toThrow();
  expect(() => optionalLogins({ COMPANION_GOOGLE_CLIENT_SECRET: 'example' })).toThrow();
  const providers = optionalLogins({ COMPANION_GOOGLE_CLIENT_ID: 'client', COMPANION_GOOGLE_CLIENT_SECRET: 'example',
    COMPANION_APPLE_CLIENT_ID: 'service', COMPANION_APPLE_CLIENT_SECRET: 'example' });
  expect(providers.google?.disableImplicitSignUp).toBe(true);
  expect(providers.apple?.disableImplicitSignUp).toBe(true);
});

const env = { NODE_ENV: 'production', BETTER_AUTH_URL: 'https://app.example.org', BETTER_AUTH_SECRET: crypto.randomUUID() };
const oidc = { OIDC_ISSUER: 'https://login.example.org/realms/home', OIDC_CLIENT_ID: 'web', OIDC_CLIENT_SECRET: 'test' };

it('keeps external login optional and scopes each provider to its issuer', () => {
  expect(authConfiguration(env).provider).toBeUndefined();
  const provider = authConfiguration({ ...env, ...oidc }).provider!;
  expect(provider.discoveryUrl).toBe(oidc.OIDC_ISSUER + '/.well-known/openid-configuration');
  expect(provider).toMatchObject({ pkce: true, requireIdTokenVerification: true, requireEmailVerification: true });
  expect(authConfiguration({ ...env, ...oidc, OIDC_ISSUER: oidc.OIDC_ISSUER + '2' }).provider?.providerId).not.toBe(
    provider.providerId,
  );
});

it('rejects unsafe production settings and partially configured OIDC', () => {
  for (const override of [
    { BETTER_AUTH_URL: 'http://localhost' },
    { BETTER_AUTH_SECRET: 'short' },
    { BETTER_AUTH_SETUP_TOKEN: 'short' },
    { OIDC_CLIENT_ID: 'web' },
    { ...oidc, OIDC_ISSUER: 'http://login.example.org' },
    { ...oidc, OIDC_ISSUER: 'https://secret@login.example.org' },
  ])
    expect(() => authConfiguration({ ...env, ...override })).toThrow();
});
