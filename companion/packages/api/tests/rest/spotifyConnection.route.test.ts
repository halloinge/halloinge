import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  device: vi.fn(),
  token: vi.fn(),
  status: vi.fn(),
  configured: vi.fn(),
  launch: vi.fn(),
  finish: vi.fn(),
}));
vi.mock('../../src/devices/devicePairing.service.js', () => ({ getDeviceByApiKey: mocks.device }));
vi.mock('../../src/apps/spotifyConnection.service.js', () => ({
  patientAccessToken: mocks.token,
  connectionStatus: mocks.status,
  spotifyConfiguration: mocks.configured,
  launchConnection: mocks.launch,
  finishConnection: mocks.finish,
}));
import { deviceApiKeyAuth } from '../../src/devices/deviceAuth.middleware.js';
import { authorize, callback, deviceStatus, deviceToken } from '../../src/apps/spotifyConnection.controller.js';
const app = express();
app.get('/authorize', authorize);
app.get('/callback', callback);
app.get('/status', deviceApiKeyAuth, deviceStatus);
app.get('/token', deviceApiKeyAuth, deviceToken);
app.use((error: any, _req: any, res: any, _next: any) =>
  res.status(error.statusCode || 500).send({ message: error.message })
);
const key = `avmk_${'a'.repeat(64)}`;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.token.mockResolvedValue({ accessToken: 'short-lived', expiresIn: 3600 });
});
describe('Spotify device access isolation', () => {
  it('rejects missing and revoked device keys', async () => {
    await request(app).get('/token').expect(401);
    mocks.device.mockRejectedValue({ statusCode: 401, message: 'revoked' });
    await request(app).get('/token').set('x-device-key', key).expect(401);
    expect(mocks.token).not.toHaveBeenCalled();
  });
  it('derives scope only from the current assignment, including after a device switch', async () => {
    for (const patient of ['patient-a', 'patient-b']) {
      mocks.device.mockResolvedValue({ device: { patient, organization: 'organization-a' } });
      const response = await request(app)
        .get('/token?patient=attacker&organization=attacker')
        .set('x-device-key', key)
        .expect(200);
      expect(mocks.token).toHaveBeenLastCalledWith({ patient, organization: 'organization-a' });
      expect(response.headers['cache-control']).toContain('no-store');
      expect(response.body).toEqual({ accessToken: 'short-lived', expiresIn: 3600 });
    }
  });
  it('does not issue tokens for an unassigned device', async () => {
    mocks.device.mockResolvedValue({ device: { patient: null, organization: 'organization-a' } });
    await request(app).get('/token').set('x-device-key', key).expect(409);
    expect(mocks.token).not.toHaveBeenCalled();
    mocks.configured.mockReturnValue({});
    await request(app)
      .get('/status')
      .set('x-device-key', key)
      .expect(200, { connected: false, configured: true, revision: null });
  });
});

describe('Spotify OAuth browser flow', () => {
  it('sets a secure HttpOnly browser cookie before redirecting to Spotify', async () => {
    mocks.configured.mockReturnValue({ redirectUri: 'https://api.example.test/v1/apps/spotify/callback' });
    mocks.launch.mockResolvedValue({
      authorizeUrl: 'https://accounts.spotify.com/authorize?state=example',
      browser: 'browser-proof',
      stateHash: 'state-hash',
    });
    const result = await request(app)
      .get(`/authorize?ticket=${'a'.repeat(43)}`)
      .expect(302);
    expect(result.headers.location).toMatch(/^https:\/\/accounts.spotify.com\//);
    const cookie = result.headers['set-cookie'][0];
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/v1/apps/spotify/callback'])
      expect(cookie).toContain(flag);
    expect(result.headers['referrer-policy']).toBe('no-referrer');
  });
  it('passes the browser proof to the callback and never puts credentials into the result page', async () => {
    const { hashSpotifySecret } = await import('../../src/apps/spotifyConnection.crypto.js');
    mocks.configured.mockReturnValue({ redirectUri: 'https://api.example.test/v1/apps/spotify/callback' });
    mocks.finish.mockResolvedValue(undefined);
    const state = 'a'.repeat(43);
    const result = await request(app)
      .get(`/callback?state=${state}&code=secret-code`)
      .set('Cookie', `avmk_spotify_${hashSpotifySecret(state)}=browser-proof`)
      .expect(200);
    expect(mocks.finish).toHaveBeenCalledWith(state, 'browser-proof', 'secret-code');
    expect(result.text).toContain('Spotify ist verbunden');
    expect(result.text).not.toContain('secret-code');
    expect(result.text).not.toContain('browser-proof');
    expect(result.headers['cache-control']).toContain('no-store');
    mocks.finish.mockRejectedValue(new Error('private-token'));
    const failed = await request(app).get(`/callback?state=${state}&error=access_denied`).expect(400);
    expect(failed.text).toContain('Spotify wurde nicht verbunden');
    expect(failed.text).not.toContain('private-token');
  });
  it('registers patient management routes behind authentication', async () => {
    const fullApp = (await import('../../src/app.js')).default;
    const path = '/v1/apps/65a63cfdc48687aa35b8a97e/spotify-connection';
    await request(fullApp).get(path).expect(401);
    await request(fullApp).post(path).expect(401);
    await request(fullApp).delete(path).expect(401);
  });
});
