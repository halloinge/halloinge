import { randomBytes } from 'node:crypto';
import { ApiError, usersService } from '@internetderdinge/api';
import { SpotifyAuthorization, SpotifyConnection } from './spotifyConnection.model.js';
import {
  decryptSpotifySecret,
  encryptSpotifySecret,
  hashSpotifySecret,
  spotifySecretConfigured,
} from './spotifyConnection.crypto.js';

export type SpotifyPatient = { patient: string; organization: string };
const random = () => randomBytes(32).toString('base64url');
const context = (scope: SpotifyPatient) => `${scope.organization}:${scope.patient}`;
const scopes = 'streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state';
export function spotifyConfiguration() {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim();
  const redirectUri = process.env.SPOTIFY_REDIRECT_URI?.trim();
  if (!clientId || !redirectUri || !spotifySecretConfigured()) return null;
  try {
    const url = new URL(redirectUri);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)))
      return null;
    if (!url.pathname.endsWith('/apps/spotify/callback') || url.search || url.hash || url.username || url.password)
      return null;
    return { clientId, redirectUri };
  } catch {
    return null;
  }
}
function requiredConfiguration() {
  const config = spotifyConfiguration();
  if (!config) throw new ApiError(503, 'Die Spotify-Verbindung ist serverseitig noch nicht eingerichtet.');
  return config;
}
async function assertPatientScope(scope: SpotifyPatient) {
  const patient: any = await usersService.getById(scope.patient);
  if (!patient || String(patient.organization) !== scope.organization)
    throw new ApiError(403, 'Die Patientenzuordnung hat sich geändert.');
}
export async function connectionStatus(scope: SpotifyPatient) {
  await assertPatientScope(scope);
  const entry = await SpotifyConnection.findOne(scope).select('+refreshCipher').lean();
  return {
    configured: Boolean(spotifyConfiguration()),
    connected: Boolean(entry?.refreshCipher),
    revision: entry?.revision || null,
  };
}
export async function startConnection(scope: SpotifyPatient) {
  await assertPatientScope(scope);
  const config = requiredConfiguration();
  const ticket = random();
  const state = random();
  const verifier = randomBytes(64).toString('base64url');
  const stateHash = hashSpotifySecret(state);
  await SpotifyConnection.findOneAndUpdate(
    scope,
    {
      $set: { flowId: stateHash },
      $setOnInsert: { ...scope, revision: random() },
    },
    { upsert: true }
  );
  await SpotifyAuthorization.create({
    ...scope,
    ticketHash: hashSpotifySecret(ticket),
    stateHash,
    verifierCipher: encryptSpotifySecret(verifier, context(scope)),
    stateCipher: encryptSpotifySecret(state, context(scope)),
    expiresAt: new Date(Date.now() + 10 * 60_000),
  });
  const authorizeUrl = new URL('authorize', config.redirectUri);
  authorizeUrl.searchParams.set('ticket', ticket);
  return { authorizeUrl: authorizeUrl.toString() };
}
export async function launchConnection(ticket: string) {
  const config = requiredConfiguration();
  const browser = random();
  const entry = await SpotifyAuthorization.findOneAndUpdate(
    {
      ticketHash: hashSpotifySecret(ticket),
      browserHash: { $exists: false },
      expiresAt: { $gt: new Date() },
    },
    { $set: { browserHash: hashSpotifySecret(browser) } },
    { new: true }
  ).lean();
  if (!entry) throw new ApiError(400, 'Die Spotify-Anmeldung ist abgelaufen. Bitte erneut verbinden.');
  const scope = { patient: String(entry.patient), organization: String(entry.organization) };
  const state = decryptSpotifySecret(entry.stateCipher, context(scope));
  const url = new URL('https://accounts.spotify.com/authorize');
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: scopes,
    state,
    code_challenge_method: 'S256',
    code_challenge: Buffer.from(
      hashSpotifySecret(decryptSpotifySecret(entry.verifierCipher, context(scope))),
      'hex'
    ).toString('base64url'),
    show_dialog: 'true',
  }).toString();
  return { authorizeUrl: url.toString(), browser, stateHash: entry.stateHash };
}
class TokenError extends Error {
  constructor(readonly invalidGrant: boolean) {
    super('Spotify token exchange failed');
  }
}
async function requestToken(parameters: URLSearchParams) {
  let response: Response;
  try {
    response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: parameters,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError(502, 'Spotify ist gerade nicht erreichbar.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new TokenError(response.status === 400 && body.error === 'invalid_grant');
  }
  const token = await response.json();
  if (
    typeof token.access_token !== 'string' ||
    !token.access_token ||
    typeof token.expires_in !== 'number' ||
    token.expires_in <= 0
  ) {
    throw new ApiError(502, 'Spotify hat keine gültige Verbindung geliefert.');
  }
  return token;
}
export async function finishConnection(state: string, browser: string, code: string) {
  const config = requiredConfiguration();
  // Atomic, expiring, browser-bound consumption prevents callback replay and login CSRF.
  const entry = await SpotifyAuthorization.findOneAndDelete({
    stateHash: hashSpotifySecret(state),
    browserHash: hashSpotifySecret(browser),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!entry || !code || !browser) throw new ApiError(400, 'Die Spotify-Anmeldung ist ungültig oder abgelaufen.');
  const scope = { patient: String(entry.patient), organization: String(entry.organization) };
  await assertPatientScope(scope);
  const token = await requestToken(
    new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      code_verifier: decryptSpotifySecret(entry.verifierCipher, context(scope)),
    })
  );
  if (typeof token.refresh_token !== 'string' || !token.refresh_token)
    throw new ApiError(502, 'Spotify hat keine dauerhafte Verbindung geliefert.');
  const result = await SpotifyConnection.updateOne(
    { ...scope, flowId: entry.stateHash },
    {
      $set: { refreshCipher: encryptSpotifySecret(token.refresh_token, context(scope)), revision: random() },
      $unset: { flowId: 1 },
    }
  );
  if (!result.matchedCount) throw new ApiError(409, 'Diese Spotify-Anmeldung wurde inzwischen ersetzt oder getrennt.');
}
export async function disconnectConnection(scope: SpotifyPatient) {
  await SpotifyConnection.updateOne(scope, { $unset: { refreshCipher: 1, flowId: 1 }, $set: { revision: random() } });
  await SpotifyAuthorization.deleteMany(scope);
}
// Coalesce simultaneous requests from multiple devices. Never cache bearer tokens across requests.
const refreshing = new Map<string, Promise<{ accessToken: string; expiresIn: number }>>();
export async function patientAccessToken(scope: SpotifyPatient) {
  await assertPatientScope(scope);
  const key = context(scope);
  const pending = refreshing.get(key);
  if (pending) return pending;
  const operation = refreshAccessToken(scope);
  refreshing.set(key, operation);
  try {
    return await operation;
  } finally {
    if (refreshing.get(key) === operation) refreshing.delete(key);
  }
}
async function refreshAccessToken(scope: SpotifyPatient) {
  const config = requiredConfiguration();
  const entry = await SpotifyConnection.findOne(scope).select('+refreshCipher').lean();
  if (!entry?.refreshCipher) throw new ApiError(409, 'Bitte Spotify in der Companion App verbinden.');
  let token: any;
  try {
    token = await requestToken(
      new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: config.clientId,
        refresh_token: decryptSpotifySecret(entry.refreshCipher, context(scope)),
      })
    );
  } catch (error) {
    if (error instanceof TokenError && error.invalidGrant) {
      await SpotifyConnection.updateOne(
        { ...scope, refreshCipher: entry.refreshCipher },
        {
          $unset: { refreshCipher: 1 },
          $set: { revision: random() },
        }
      );
      throw new ApiError(409, 'Bitte Spotify in der Companion App erneut verbinden.');
    }
    throw new ApiError(502, 'Spotify ist gerade nicht erreichbar. Bitte später erneut versuchen.');
  }
  // Compare-and-set: a refresh must not resurrect a disconnected or replaced connection.
  const result = await SpotifyConnection.updateOne(
    { ...scope, refreshCipher: entry.refreshCipher, revision: entry.revision },
    {
      $set: {
        refreshCipher:
          typeof token.refresh_token === 'string' && token.refresh_token
            ? encryptSpotifySecret(token.refresh_token, context(scope))
            : entry.refreshCipher,
      },
    }
  );
  if (!result.matchedCount) throw new ApiError(409, 'Die Spotify-Verbindung hat sich geändert. Bitte erneut versuchen.');
  return { accessToken: token.access_token as string, expiresIn: token.expires_in as number };
}
