import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptSpotifySecret, encryptSpotifySecret } from '../../src/apps/spotifyConnection.crypto.js';

const db = vi.hoisted(() => ({
  connection: { findOne: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
  authorization: { create: vi.fn(), findOneAndUpdate: vi.fn(), findOneAndDelete: vi.fn(), deleteMany: vi.fn() },
  patient: vi.fn(),
}));
vi.mock('../../src/apps/spotifyConnection.model.js', () => ({
  SpotifyConnection: db.connection,
  SpotifyAuthorization: db.authorization,
}));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class extends Error {
    constructor(public statusCode: number, message: string) {
      super(message);
    }
  },
  usersService: { getById: db.patient },
}));
import {
  connectionStatus,
  disconnectConnection,
  finishConnection,
  launchConnection,
  patientAccessToken,
  spotifyConfiguration,
  startConnection,
} from '../../src/apps/spotifyConnection.service.js';
const scope = { patient: '65a63cfdc48687aa35b8a97e', organization: '65a63cfdc48687aa35b8a97f' };
const context = `${scope.organization}:${scope.patient}`;
const query = (value: unknown) => ({ select: () => ({ lean: async () => value }), lean: async () => value });
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('SPOTIFY_CLIENT_ID', 'client');
  vi.stubEnv('SPOTIFY_REDIRECT_URI', 'https://api.example.test/v1/apps/spotify/callback');
  vi.stubEnv('SPOTIFY_CONNECTION_ENCRYPTION_KEY', 'a'.repeat(32));
  fetchMock = vi
    .fn()
    .mockResolvedValue(Response.json({ access_token: 'access', refresh_token: 'rotated', expires_in: 3600 }));
  vi.stubGlobal('fetch', fetchMock);
  db.connection.updateOne.mockResolvedValue({ matchedCount: 1 });
  db.patient.mockResolvedValue({ organization: scope.organization });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('patient Spotify credential storage', () => {
  it('encrypts secrets with patient and organization binding and rejects tampering', () => {
    const cipher = encryptSpotifySecret('secret-refresh', context);
    expect(cipher).not.toContain('secret-refresh');
    expect(decryptSpotifySecret(cipher, context)).toBe('secret-refresh');
    expect(() => decryptSpotifySecret(cipher, `other:${scope.patient}`)).toThrow();
    expect(() => decryptSpotifySecret(cipher, `${scope.organization}:other`)).toThrow();
    const tampered = Buffer.from(cipher, 'base64url');
    tampered[30] ^= 1;
    expect(() => decryptSpotifySecret(tampered.toString('base64url'), context)).toThrow();
  });
  it('requires a stable key and secure, explicit callback configuration', async () => {
    expect(await spotifyConfiguration()).not.toBeNull();
    vi.stubEnv('SPOTIFY_REDIRECT_URI', 'http://public.example/v1/apps/spotify/callback');
    expect(await spotifyConfiguration()).toBeNull();
    vi.stubEnv('SPOTIFY_REDIRECT_URI', 'http://127.0.0.1:9002/v1/apps/spotify/callback');
    expect(await spotifyConfiguration()).not.toBeNull();
    vi.stubEnv('SPOTIFY_CONNECTION_ENCRYPTION_KEY', 'short');
    expect(await spotifyConfiguration()).toBeNull();
    expect(() => encryptSpotifySecret('secret', context)).toThrow();
  });
  it('status never exposes stored credentials', async () => {
    db.connection.findOne.mockReturnValue(query({ refreshCipher: 'encrypted', revision: 'revision' }));
    expect(await connectionStatus(scope)).toEqual({ configured: true, connected: true, revision: 'revision' });
    expect(db.connection.findOne).toHaveBeenCalledWith(scope);
  });
  it('starts a patient-bound expiring PKCE flow and returns only the launch URL', async () => {
    const result = await startConnection(scope);
    expect(Object.keys(result)).toEqual(['authorizeUrl']);
    expect(result.authorizeUrl).toMatch(/^https:\/\/api.example.test\/v1\/apps\/spotify\/authorize\?ticket=/);
    const stored = db.authorization.create.mock.calls[0][0];
    expect(stored).toMatchObject(scope);
    expect(stored.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(stored.ticketHash).not.toBe(new URL(result.authorizeUrl).searchParams.get('ticket'));
    db.authorization.findOneAndUpdate.mockReturnValue(query(stored));
    const launched = await launchConnection(new URL(result.authorizeUrl).searchParams.get('ticket')!);
    const params = new URL(launched.authorizeUrl).searchParams;
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.get('state')).toBe(decryptSpotifySecret(stored.stateCipher, context));
    expect(db.authorization.findOneAndUpdate.mock.calls[0][0]).toMatchObject({ browserHash: { $exists: false } });
  });
  it('rejects expired, reused or browser-mismatched callbacks without contacting Spotify', async () => {
    db.authorization.findOneAndDelete.mockReturnValue(query(null));
    await expect(finishConnection('state', 'wrong-browser', 'code')).rejects.toMatchObject({ statusCode: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.authorization.findOneAndDelete.mock.calls[0][0]).toMatchObject({
      expiresAt: { $gt: expect.any(Date) },
      browserHash: expect.any(String),
    });
  });
  it('rejects a patient moved to a different organization during authorization', async () => {
    db.authorization.findOneAndDelete.mockReturnValue(query(scope));
    db.patient.mockResolvedValue({ organization: 'another-org' });
    await expect(finishConnection('state', 'browser', 'code')).rejects.toMatchObject({ statusCode: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('stores the refresh token encrypted and prevents a late callback resurrecting a disconnected flow', async () => {
    db.authorization.findOneAndDelete.mockReturnValue(
      query({ ...scope, stateHash: 'flow', verifierCipher: encryptSpotifySecret('verifier', context) })
    );
    db.connection.updateOne.mockResolvedValue({ matchedCount: 0 });
    await expect(finishConnection('state', 'browser', 'code')).rejects.toMatchObject({ statusCode: 409 });
    const [filter, update] = db.connection.updateOne.mock.calls[0];
    expect(filter).toEqual({ ...scope, flowId: 'flow' });
    expect(decryptSpotifySecret(update.$set.refreshCipher, context)).toBe('rotated');
    expect(update.$set).not.toHaveProperty('access_token');
  });
  it('refreshes the same patient connection for replacement devices without exposing the refresh token', async () => {
    const refreshCipher = encryptSpotifySecret('refresh', context);
    db.connection.findOne.mockReturnValue(query({ refreshCipher, revision: 'rev' }));
    const [first, replacement] = await Promise.all([patientAccessToken(scope), patientAccessToken({ ...scope })]);
    expect(first).toEqual({ accessToken: 'access', expiresIn: 3600 });
    expect(replacement).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(db.connection.findOne).toHaveBeenCalledWith(scope);
    const [filter, update] = db.connection.updateOne.mock.calls[0];
    expect(filter).toEqual({ ...scope, refreshCipher, revision: 'rev' });
    expect(decryptSpotifySecret(update.$set.refreshCipher, context)).toBe('rotated');
  });
  it('keeps the refresh token when Spotify does not rotate it', async () => {
    const refreshCipher = encryptSpotifySecret('refresh', context);
    db.connection.findOne.mockReturnValue(query({ refreshCipher, revision: 'rev' }));
    fetchMock.mockResolvedValue(Response.json({ access_token: 'access', expires_in: 3600 }));
    await patientAccessToken(scope);
    expect(db.connection.updateOne.mock.calls[0][1].$set.refreshCipher).toBe(refreshCipher);
  });
  it('rejects stale device assignments after the patient moves organization', async () => {
    db.patient.mockResolvedValue({ organization: 'other' });
    await expect(patientAccessToken(scope)).rejects.toMatchObject({ statusCode: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('does not hand out a token if disconnect won the race against refresh', async () => {
    db.connection.findOne.mockReturnValue(
      query({ refreshCipher: encryptSpotifySecret('refresh', context), revision: 'rev' })
    );
    db.connection.updateOne.mockResolvedValue({ matchedCount: 0 });
    await expect(patientAccessToken(scope)).rejects.toMatchObject({ statusCode: 409 });
  });
  it('clears revoked grants conditionally, but preserves tokens on transient failure', async () => {
    const refreshCipher = encryptSpotifySecret('refresh', context);
    db.connection.findOne.mockReturnValue(query({ refreshCipher }));
    fetchMock.mockResolvedValue(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expect(patientAccessToken(scope)).rejects.toMatchObject({ statusCode: 409 });
    expect(db.connection.updateOne).toHaveBeenCalledWith(
      { ...scope, refreshCipher },
      expect.objectContaining({ $unset: { refreshCipher: 1 } })
    );
    db.connection.updateOne.mockClear();
    fetchMock.mockResolvedValue(Response.json({ error: 'temporarily_unavailable' }, { status: 503 }));
    await expect(patientAccessToken(scope)).rejects.toMatchObject({ statusCode: 502 });
    expect(db.connection.updateOne).not.toHaveBeenCalled();
  });
  it('disconnect invalidates pending authorization as well as the stored refresh token', async () => {
    await disconnectConnection(scope);
    expect(db.connection.updateOne).toHaveBeenCalledWith(
      scope,
      expect.objectContaining({ $unset: { refreshCipher: 1, flowId: 1 } })
    );
    expect(db.authorization.deleteMany).toHaveBeenCalledWith(scope);
  });
});
