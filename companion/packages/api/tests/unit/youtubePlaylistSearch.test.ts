import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@internetderdinge/api', () => ({
  logger: { error: vi.fn() },
  ApiError: class extends Error {
    constructor(public statusCode: number, message: string) { super(message); }
  },
}));
const playlist = { id: { playlistId: 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7' }, snippet: { title: 'Musik &amp; Tanz', channelTitle: 'Kanal' } };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('YOUTUBE_API_KEY', 'test-key');
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('YouTube playlist search', () => {
  it('requests playlists, normalizes and deduplicates results and caches each page', async () => {
    vi.mocked(fetch).mockImplementation(async () => response({ items: [null, {}, playlist, playlist, { id: { videoId: 'abcdefghijk' } }], nextPageToken: 'next-page' }));
    const { searchPlaylists } = await import('../../src/devices/deviceYoutube.service.js');
    const result = await searchPlaylists(' Musik & Tanz ', undefined);
    expect(result).toEqual({ results: [{ playlistId: playlist.id.playlistId, name: 'Musik & Tanz', owner: 'Kanal' }], nextPageToken: 'next-page' });
    await searchPlaylists('Musik & Tanz', undefined);
    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(String(vi.mocked(fetch).mock.calls[0][0]));
    expect(url.searchParams.get('type')).toBe('playlist');
    expect(url.searchParams.get('q')).toBe('Musik & Tanz');
    expect(url.searchParams.get('part')).toBe('snippet');
    await searchPlaylists('Musik & Tanz', 'next-page');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(new URL(String(vi.mocked(fetch).mock.calls[1][0])).searchParams.get('pageToken')).toBe('next-page');
    expect(JSON.stringify(result)).not.toContain('test-key');
  });
  it('handles missing configuration and rejects invalid input without fetching', async () => {
    const { searchPlaylists } = await import('../../src/devices/deviceYoutube.service.js');
    for (const q of ['', 'x', 'x'.repeat(101), ['Musik']]) {
      await expect(searchPlaylists(q, undefined)).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(searchPlaylists('Musik', 'bad token')).rejects.toMatchObject({ statusCode: 400 });
    vi.stubEnv('YOUTUBE_API_KEY', '');
    await expect(searchPlaylists('Musik', undefined)).rejects.toMatchObject({ statusCode: 503 });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('returns an empty final page and rejects malformed responses', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(response({ items: [] })).mockResolvedValueOnce(response({}));
    const { searchPlaylists } = await import('../../src/devices/deviceYoutube.service.js');
    expect(await searchPlaylists('Musik', undefined)).toEqual({ results: [], nextPageToken: null });
    await expect(searchPlaylists('Tanz', undefined)).rejects.toMatchObject({ statusCode: 502 });
  });
  it('reports quota exhaustion instead of caching an empty page', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(response({ error: { errors: [{ reason: 'quotaExceeded' }] } }, 403)).mockResolvedValueOnce(response({ items: [] }));
    const { searchPlaylists } = await import('../../src/devices/deviceYoutube.service.js');
    await expect(searchPlaylists('Musik', undefined)).rejects.toThrow('Kontingent');
    await expect(searchPlaylists('Musik', undefined)).resolves.toEqual({ results: [], nextPageToken: null });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('validates query and page token at the HTTP boundary', async () => {
    const { youtubeSearchRequestSchema } = await import('../../src/apps/apps.schemas.js');
    expect(youtubeSearchRequestSchema.query.parse({ q: ' Musik ', pageToken: 'page-2' })).toEqual({ q: 'Musik', pageToken: 'page-2' });
    for (const input of [{ q: ' ' }, { q: ['Musik'] }, { q: 'x'.repeat(101) }, { q: 'Musik', pageToken: 'x'.repeat(257) }, { q: 'Musik', pageToken: 'bad token' }]) {
      expect(youtubeSearchRequestSchema.query.safeParse(input).success).toBe(false);
    }
  });
});
