import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const playlist = { id: '37i9dQZF1DXcBWIGoYBM5M', name: 'Lieblingsmusik', owner: { display_name: 'Spotify' } };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('SPOTIFY_CLIENT_ID', 'test-client');
  vi.stubEnv('SPOTIFY_CLIENT_SECRET', 'test-secret');
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const token = () => reply({ access_token: 'token', expires_in: 3600 });
const page = () => reply({ playlists: { items: [null, {}, playlist, playlist], next: 'https://api.spotify.com/v1/search?offset=10' } });

describe('Spotify playlist search', () => {
  it('maps valid unique results, uses encoded search and reuses its token', async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(page()).mockResolvedValueOnce(page());
    const { searchSpotifyPlaylists } = await import('../../src/apps/spotifySearch.service.js');
    expect(await searchSpotifyPlaylists('Jazz & Blues')).toEqual({ results: [{ playlistId: playlist.id, name: playlist.name, owner: 'Spotify' }], nextOffset: 10 });
    await searchSpotifyPlaylists('Jazz & Blues', 10);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const url = fetchMock.mock.calls[1][0] as URL;
    expect(url.searchParams.get('q')).toBe('Jazz & Blues');
    expect(url.searchParams.get('type')).toBe('playlist');
    expect(url.searchParams.get('limit')).toBe('10');
    expect((fetchMock.mock.calls[2][0] as URL).searchParams.get('offset')).toBe('10');
  });
  it('reports missing configuration without making an external request', async () => {
    vi.stubEnv('SPOTIFY_CLIENT_SECRET', '');
    const { searchSpotifyPlaylists } = await import('../../src/apps/spotifySearch.service.js');
    await expect(searchSpotifyPlaylists('Jazz')).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('drops cached tokens immediately after changing or removing the secret', async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(page()).mockResolvedValueOnce(token()).mockResolvedValueOnce(page());
    const { searchSpotifyPlaylists } = await import('../../src/apps/spotifySearch.service.js');
    await searchSpotifyPlaylists('Jazz');
    vi.stubEnv('SPOTIFY_CLIENT_SECRET', 'new-test-secret');
    await searchSpotifyPlaylists('Jazz');
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Basic ' + Buffer.from('test-client:new-test-secret').toString('base64'));
    vi.stubEnv('SPOTIFY_CLIENT_SECRET', '');
    await expect(searchSpotifyPlaylists('Jazz')).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it('refreshes a rejected token once', async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(reply({}, 401)).mockResolvedValueOnce(token()).mockResolvedValueOnce(page());
    const { searchSpotifyPlaylists } = await import('../../src/apps/spotifySearch.service.js');
    expect((await searchSpotifyPlaylists('Jazz')).results).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it('reports throttling rather than an empty search result', async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(reply({}, 429));
    const { searchSpotifyPlaylists } = await import('../../src/apps/spotifySearch.service.js');
    await expect(searchSpotifyPlaylists('Jazz')).rejects.toMatchObject({ status: 429 });
  });
  it('returns an empty final page and rejects malformed responses', async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(reply({ playlists: { items: [], next: null } })).mockResolvedValueOnce(reply({}));
    const { searchSpotifyPlaylists } = await import('../../src/apps/spotifySearch.service.js');
    expect(await searchSpotifyPlaylists('Jazz')).toEqual({ results: [], nextOffset: null });
    await expect(searchSpotifyPlaylists('Jazz')).rejects.toThrow();
  });
});


describe('Spotify search request validation', () => {
  it('bounds queries and pagination and rejects non-scalar input', async () => {
    const { spotifySearchRequestSchema } = await import('../../src/apps/apps.schemas.js');
    const schema = spotifySearchRequestSchema.query;
    expect(schema.parse({ q: ' Jazz ', offset: '10' })).toEqual({ q: 'Jazz', offset: 10 });
    for (const input of [{ q: ' ' }, { q: 'x'.repeat(101) }, { q: ['Jazz'] }, { q: 'Jazz', offset: -1 }, { q: 'Jazz', offset: 1001 }, { q: 'Jazz', offset: 0.5 }]) {
      expect(schema.safeParse(input).success).toBe(false);
    }
  });
});
