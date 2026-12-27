import { createHash } from 'node:crypto';
import { providerCredentials } from '../providerKeys/store.js';
import { z } from 'zod';

export class SpotifySearchError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const playlistSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9]{22}$/),
  name: z.string().trim().min(1),
  owner: z.object({ display_name: z.string().nullish() }).nullish(),
});
type SearchToken = { value: string; expiresAt: number };
type TokenCache = {
  fingerprint: string;
  token?: SearchToken;
  pending?: Promise<SearchToken>;
};
let cache: TokenCache | undefined;

async function accessToken(): Promise<SearchToken> {
  const { clientId, clientSecret } = await providerCredentials('spotify');
  if (!clientId || !clientSecret) {
    cache = undefined;
    throw new SpotifySearchError(503, 'Die Playlist-Suche ist noch nicht eingerichtet. Sie können weiterhin einen Spotify-Link hinzufügen.');
  }
  // An in-flight request may finish after the owner has replaced the credentials.
  const fingerprint = createHash('sha256').update(JSON.stringify([clientId, clientSecret])).digest('hex');
  if (cache?.fingerprint !== fingerprint) cache = { fingerprint };
  const current = cache;
  if (current.token && current.token.expiresAt > Date.now()) return current.token;
  if (current.pending) return current.pending;
  current.pending = (async () => {
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', redirect: 'error',
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'client_credentials' }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new SpotifySearchError(502, 'Die Verbindung zu Spotify ist derzeit nicht möglich. Bitte versuchen Sie es später erneut.');
    const token = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() }).parse(await response.json());
    current.token = { value: token.access_token, expiresAt: Date.now() + Math.max(0, token.expires_in - 60) * 1000 };
    return current.token;
  })();
  try { return await current.pending; } finally { current.pending = undefined; }
}

export async function searchSpotifyPlaylists(query: string, offset = 0) {
  const url = new URL('https://api.spotify.com/v1/search');
  url.search = new URLSearchParams({ q: query.trim(), type: 'playlist', market: 'DE', limit: '10', offset: String(offset) }).toString();
  let response: Response | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await accessToken();
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token.value}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (response.status !== 401) break;
    if (cache && Object.is(cache.token, token)) cache.token = undefined;
  }
  if (response!.status === 429) throw new SpotifySearchError(429, 'Spotify erhält gerade zu viele Suchanfragen. Bitte versuchen Sie es später erneut.');
  if (!response!.ok) throw new SpotifySearchError(502, 'Die Playlist-Suche ist derzeit nicht erreichbar. Bitte versuchen Sie es später erneut.');
  const data = z.object({ playlists: z.object({ items: z.array(z.unknown()), next: z.string().nullable() }) }).parse(await response!.json());
  const seen = new Set<string>();
  const results = data.playlists.items.flatMap(item => {
    const parsed = playlistSchema.safeParse(item);
    if (!parsed.success || seen.has(parsed.data.id)) return [];
    seen.add(parsed.data.id);
    return [{ playlistId: parsed.data.id, name: parsed.data.name.slice(0, 160), owner: parsed.data.owner?.display_name || '' }];
  });
  return { results, nextOffset: data.playlists.next && offset + 10 <= 1000 ? offset + 10 : null };
}
