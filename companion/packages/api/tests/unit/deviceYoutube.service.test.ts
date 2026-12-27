import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@internetderdinge/api', () => ({
  logger: { error: vi.fn() },
  ApiError: class ApiError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
}));

import * as service from '../../src/devices/deviceYoutube.service.js';
import { DEFAULT_YOUTUBE_PLAYLISTS } from '../../src/devices/deviceYoutube.defaults.js';
import { youtubeStatusResponseSchema } from '../../src/devices/deviceYoutube.schemas.js';

const configuredSettings = {
  youtube: {
    playlists: [{ playlistId: 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7' }],
  },
};

describe('device YouTube service', () => {
  beforeEach(() => {
    vi.stubEnv('YOUTUBE_API_KEY', 'youtube-test-key');
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('exposes four distinct examples through the status response schema', () => {
    const status = youtubeStatusResponseSchema.parse({ configured: true, defaultPlaylists: DEFAULT_YOUTUBE_PLAYLISTS });
    expect(status.defaultPlaylists).toHaveLength(4);
    expect(new Set(status.defaultPlaylists.map(({ playlistId }) => playlistId)).size).toBe(4);
  });

  it('reports missing YouTube configuration without attempting an upstream request', async () => {
    vi.stubEnv('YOUTUBE_API_KEY', '');

    expect(await service.hasYouTubeConfiguration()).toBe(false);
    await expect(service.searchVideos('Musik', undefined)).rejects.toMatchObject({ statusCode: 503 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects playlist IDs that the paired patient has not enabled', async () => {
    await expect(
      service.listPlaylistVideos(configuredSettings, 'PLdQw4w9WgXcQ0yxFJvYVgMZyqLrF4J3h1', undefined)
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(DEFAULT_YOUTUBE_PLAYLISTS)('loads the example $name when no playlists are configured', async ({ playlistId }) => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ items: [] })));

    await expect(service.listPlaylistVideos({ youtube: { playlists: [] } }, playlistId, 'empty-settings')).resolves.toEqual({
      videos: [],
      nextPageToken: null,
    });
    expect(new URL(String(vi.mocked(fetch).mock.calls[0][0])).searchParams.get('playlistId')).toBe(playlistId);
  });

  it('provides examples for devices without YouTube settings', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ items: [] })));
    await expect(service.listPlaylistVideos(undefined, DEFAULT_YOUTUBE_PLAYLISTS[0].playlistId, 'missing-settings'))
      .resolves.toEqual({ videos: [], nextPageToken: null });
  });

  it('does not enable examples alongside a personal playlist', async () => {
    await expect(service.listPlaylistVideos(configuredSettings, DEFAULT_YOUTUBE_PLAYLISTS[0].playlistId, undefined))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('still rejects arbitrary playlists when the configuration is empty', async () => {
    await expect(service.listPlaylistVideos({}, 'PLnotAnEnabledPlaylist', undefined))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns an actionable message when Google reports that the API is disabled', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { errors: [{ reason: 'accessNotConfigured' }] },
        }),
        { status: 403 }
      )
    );

    await expect(service.searchVideos('Musik', undefined)).rejects.toMatchObject({
      statusCode: 502,
      message: 'YouTube Data API v3 ist für das Google-Cloud-Projekt nicht aktiviert.',
    });
  });

  it('returns only public, embeddable videos from an enabled playlist', async () => {
    const upstream = vi.mocked(fetch);
    upstream
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                snippet: {
                  resourceId: { videoId: 'abc123DEF45' },
                  title: '  Lieblingslied  ',
                  channelTitle: 'Kanal',
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg' } },
                },
              },
              {
                snippet: {
                  resourceId: { videoId: 'def456GHI78' },
                  title: 'Nicht einbettbar',
                },
              },
            ],
            nextPageToken: 'next_page',
          })
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              { id: 'abc123DEF45', status: { embeddable: true, privacyStatus: 'public' } },
              { id: 'def456GHI78', status: { embeddable: false, privacyStatus: 'public' } },
            ],
          })
        )
      );

    await expect(
      service.listPlaylistVideos(configuredSettings, 'PLrAXtmRdnEQy6nuLMHjMZOz59Oq8Pzfy7', undefined)
    ).resolves.toEqual({
      videos: [
        {
          videoId: 'abc123DEF45',
          title: 'Lieblingslied',
          channelName: 'Kanal',
          thumbnailUrl: 'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg',
        },
      ],
      nextPageToken: 'next_page',
    });
    expect(upstream).toHaveBeenCalledTimes(2);
  });
});
