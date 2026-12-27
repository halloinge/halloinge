import { spotifyRedirectUri } from '../providerKeys/store.js';
import type { Request, Response } from 'express';
import { ApiError, catchAsync } from '@internetderdinge/api';
import * as spotify from './spotifyConnection.service.js';
import { hashSpotifySecret } from './spotifyConnection.crypto.js';

const patientScope = (res: Response): spotify.SpotifyPatient => ({
  patient: String(res.locals.appsPatient.id || res.locals.appsPatient._id),
  organization: String(res.locals.appsPatient.organization),
});
const deviceScope = (res: Response): spotify.SpotifyPatient => {
  if (!res.locals.device.patient) throw new ApiError(409, 'Diesem Gerät ist noch kein Patient zugeordnet.');
  return { patient: String(res.locals.device.patient), organization: String(res.locals.device.organization) };
};
const noStore = (res: Response) => res.set('cache-control', 'private, no-store');
export const getStatus = catchAsync(async (_req: Request, res: Response) => {
  noStore(res).send(await spotify.connectionStatus(patientScope(res)));
});
export const connect = catchAsync(async (_req: Request, res: Response) => {
  noStore(res).send(await spotify.startConnection(patientScope(res)));
});
export const disconnect = catchAsync(async (_req: Request, res: Response) => {
  await spotify.disconnectConnection(patientScope(res));
  noStore(res).status(204).end();
});
export const deviceStatus = catchAsync(async (_req: Request, res: Response) => {
  if (!res.locals.device.patient) {
    noStore(res).send({ configured: Boolean(await spotify.spotifyConfiguration()), connected: false, revision: null });
    return;
  }
  noStore(res).send(await spotify.connectionStatus(deviceScope(res)));
});
export const deviceToken = catchAsync(async (_req: Request, res: Response) => {
  noStore(res).send(await spotify.patientAccessToken(deviceScope(res)));
});
const cookieName = (stateHash: string) => `avmk_spotify_${stateHash}`;
const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: spotifyRedirectUri().startsWith('https:'),
  path: new URL(spotifyRedirectUri()).pathname,
});
export const authorize = catchAsync(async (req: Request, res: Response) => {
  const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(ticket)) throw new ApiError(400, 'Ungültige Spotify-Anmeldung.');
  const result = await spotify.launchConnection(ticket);
  res.cookie(cookieName(result.stateHash), result.browser, { ...cookieOptions(), maxAge: 10 * 60_000 });
  noStore(res).set('referrer-policy', 'no-referrer').redirect(result.authorizeUrl);
});
export const callback = async (req: Request, res: Response) => {
  noStore(res).set('referrer-policy', 'no-referrer');
  let connected = false;
  try {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw new Error('Invalid state');
    const name = cookieName(hashSpotifySecret(state));
    const raw = (req.get('cookie') || '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`));
    const browser = raw ? decodeURIComponent(raw.slice(name.length + 1)) : '';
    res.clearCookie(name, cookieOptions());
    await spotify.finishConnection(state, browser, code);
    connected = true;
  } catch {
    // Do not log callback URLs, authorization codes or token responses.
  }
  const title = connected ? 'Spotify ist verbunden' : 'Spotify wurde nicht verbunden';
  const message = connected
    ? 'Die Verbindung wurde für den Patienten gespeichert und steht seinen zugeordneten Geräten zur Verfügung. Sie können dieses Fenster schließen und zur Companion App zurückkehren.'
    : 'Bitte schließen Sie dieses Fenster und starten Sie die Verbindung in der Companion App erneut. Eine bestehende Verbindung bleibt erhalten.';
  res
    .status(connected ? 200 : 400)
    .type('html')
    .send(
      `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`
    );
};
