const user = {
  sub: "local-fixture",
  name: "Local Fixture",
  email: "fixture@example.invalid",
  email_verified: true,
};
export const fixtureSession = { user, localAccount: true, token: "fixture", expiresAt: new Date(Date.now() + 3600000).toISOString() };
