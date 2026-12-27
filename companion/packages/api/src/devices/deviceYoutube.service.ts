import { providerKey } from '../providerKeys/store.js';
import { normalizeWhitespace } from '../helpers/normalizeWhitespace.js';
import httpStatus from 'http-status';
import { logger, ApiError } from '@internetderdinge/api';
import { DEFAULT_YOUTUBE_PLAYLISTS } from './deviceYoutube.defaults.js';

const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{10,64}$/;
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;
const PAGE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,256}$/;
const PLAYLIST_CACHE_MS = 10 * 60 * 1000;
const SEARCH_CACHE_MS = 3 * 60 * 1000;

type YouTubeThumbnail = { url?: unknown };

type YouTubeSnippet = {
  title?: unknown;
  channelTitle?: unknown;
  videoOwnerChannelTitle?: unknown;
  resourceId?: { videoId?: unknown };
  thumbnails?: Record<string, YouTubeThumbnail>;
};

type PlaylistItemsResponse = {
  items?: Array<{ snippet?: YouTubeSnippet }>;
  nextPageToken?: unknown;
};

type SearchResponse = {
  items?: Array<{
    id?: { videoId?: unknown; playlistId?: unknown };
    snippet?: YouTubeSnippet;
  }>;
  nextPageToken?: unknown;
};

type VideosResponse = {
  items?: Array<{
    id?: unknown;
    status?: { embeddable?: unknown; privacyStatus?: unknown };
  }>;
};

type YouTubeErrorResponse = {
  error?: {
    errors?: Array<{ reason?: unknown }>;
  };
};

export type YouTubeVideo = {
  videoId: string;
  title: string;
  channelName: string;
  thumbnailUrl: string | null;
};

export type YouTubeVideoPage = {
  videos: YouTubeVideo[];
  nextPageToken: string | null;
};

type DeviceSettings = {
  youtube?: {
    playlists?: Array<{ playlistId?: unknown }>;
  };
};

const cache = new Map<string, { expiresAt: number; value: YouTubeVideoPage }>();

export const hasYouTubeConfiguration = async () => Boolean(await providerKey('youtube'));

const youtubeConfigurationRequired = async () => {
  const key = await providerKey('youtube');
  if (!key) {
    throw new ApiError(httpStatus.SERVICE_UNAVAILABLE, 'YouTube is not configured');
  }
  return key;
};

const safeText = (value: unknown, fallback: string, maximum = 180): string => {
  if (typeof value !== 'string') return fallback;
  const decoded = value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  const normalized = normalizeWhitespace(decoded).slice(0, maximum);
  return normalized || fallback;
};

const thumbnailUrl = (snippet: YouTubeSnippet | undefined): string | null => {
  const thumbnails = snippet?.thumbnails;
  if (!thumbnails) return null;
  for (const size of ['maxres', 'standard', 'high', 'medium', 'default']) {
    const value = thumbnails[size]?.url;
    if (typeof value !== 'string') continue;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:') return url.toString();
    } catch {
      // Try the next thumbnail size.
    }
  }
  return null;
};

const nextPageToken = (value: unknown): string | null =>
  typeof value === 'string' && PAGE_TOKEN_PATTERN.test(value) ? value : null;

const requestedPageToken = (value: unknown): string | null => {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !PAGE_TOKEN_PATTERN.test(value)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid YouTube page request');
  }
  return value;
};

const cachedPage = (key: string): YouTubeVideoPage | null => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
};

const storePage = (key: string, value: YouTubeVideoPage, lifetime: number): YouTubeVideoPage => {
  cache.set(key, { value, expiresAt: Date.now() + lifetime });
  if (cache.size > 200) {
    const oldestKey = cache.keys().next().value as string | undefined;
    if (oldestKey) cache.delete(oldestKey);
  }
  return value;
};

const configuredPlaylistIds = (settings: DeviceSettings | undefined): Set<string> =>
  new Set(
    (settings?.youtube?.playlists?.length ? settings.youtube.playlists : DEFAULT_YOUTUBE_PLAYLISTS).flatMap((playlist) =>
      typeof playlist.playlistId === 'string' && PLAYLIST_ID_PATTERN.test(playlist.playlistId)
        ? [playlist.playlistId]
        : []
    )
  );

const requireConfiguredPlaylist = (settings: DeviceSettings | undefined, playlistId: string): void => {
  if (!PLAYLIST_ID_PATTERN.test(playlistId)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid YouTube playlist');
  }
  if (!configuredPlaylistIds(settings).has(playlistId)) {
    throw new ApiError(httpStatus.FORBIDDEN, 'This YouTube playlist is not enabled for the paired device');
  }
};

const youtubeRequest = async <T>(apiKey: string, resource: string, parameters: Record<string, string>): Promise<T> => {
  const target = new URL(`https://www.googleapis.com/youtube/v3/${resource}`);
  Object.entries(parameters).forEach(([name, value]) => target.searchParams.set(name, value));

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      headers: { accept: 'application/json', 'X-Goog-Api-Key': apiKey },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    logger.error('YouTube API request failed');
    throw new ApiError(httpStatus.BAD_GATEWAY, 'YouTube is currently unavailable');
  }

  if (!upstream.ok) {
    const failure = (await upstream.json().catch(() => null)) as YouTubeErrorResponse | null;
    const reason = failure?.error?.errors?.find((entry) => typeof entry.reason === 'string')?.reason;
    throw new ApiError(
      httpStatus.BAD_GATEWAY,
      youtubeErrorMessage(resource, upstream.status, reason)
    );
  }
  return (await upstream.json()) as T;
};

const youtubeErrorMessage = (resource: string, status: number, reason: unknown): string => {
  const reasonCode = typeof reason === 'string' ? reason : '';
  logger.error('YouTube API rejected request', { resource, status });
  if (reasonCode === 'keyInvalid') return 'Der YouTube-API-Schlüssel ist ungültig.';
  if (reasonCode === 'accessNotConfigured') {
    return 'YouTube Data API v3 ist für das Google-Cloud-Projekt nicht aktiviert.';
  }
  if (['dailyLimitExceeded', 'quotaExceeded', 'userRateLimitExceeded', 'rateLimitExceeded'].includes(reasonCode)) {
    return 'Das YouTube-API-Kontingent ist derzeit ausgeschöpft.';
  }
  if (['ipRefererBlocked', 'refererBlocked', 'apiKeyServiceBlocked'].includes(reasonCode)) {
    return 'Der YouTube-API-Schlüssel erlaubt diesen Server oder diese API nicht.';
  }
  return status === httpStatus.FORBIDDEN
    ? 'YouTube kann wegen eines Konfigurations- oder Kontingentfehlers gerade nicht geladen werden.'
    : 'YouTube ist gerade nicht erreichbar.';
};

const embeddableVideoIds = async (apiKey: string, videoIds: string[]): Promise<Set<string>> => {
  if (videoIds.length === 0) return new Set();
  const response = await youtubeRequest<VideosResponse>(apiKey, 'videos', {
    part: 'status',
    id: videoIds.join(','),
    maxResults: '50',
  });
  return new Set(
    (response.items || []).flatMap((item) =>
      typeof item.id === 'string' &&
      VIDEO_ID_PATTERN.test(item.id) &&
      item.status?.embeddable === true &&
      (item.status?.privacyStatus === 'public' || item.status?.privacyStatus === 'unlisted')
        ? [item.id]
        : []
    )
  );
};

export const listPlaylistVideos = async (
  settings: DeviceSettings | undefined,
  playlistId: string,
  pageToken: unknown
): Promise<YouTubeVideoPage> => {
  const apiKey = await youtubeConfigurationRequired();
  requireConfiguredPlaylist(settings, playlistId);
  const token = requestedPageToken(pageToken);
  const key = `playlist:${playlistId}:${token || 'first'}`;
  const existing = cachedPage(key);
  if (existing) return existing;

  const result = await youtubeRequest<PlaylistItemsResponse>(apiKey, 'playlistItems', {
    part: 'snippet',
    playlistId,
    maxResults: '50',
    ...(token ? { pageToken: token } : {}),
  });
  const candidates = (result.items || []).flatMap((item) => {
    const videoId = item.snippet?.resourceId?.videoId;
    if (typeof videoId !== 'string' || !VIDEO_ID_PATTERN.test(videoId)) return [];
    return [
      {
        videoId,
        title: safeText(item.snippet?.title, 'Unbenanntes Video'),
        channelName: safeText(item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle, 'YouTube', 120),
        thumbnailUrl: thumbnailUrl(item.snippet),
      },
    ];
  });
  const allowedIds = await embeddableVideoIds(apiKey, candidates.map(({ videoId }) => videoId));
  return storePage(
    key,
    {
      videos: candidates.filter(({ videoId }) => allowedIds.has(videoId)),
      nextPageToken: nextPageToken(result.nextPageToken),
    },
    PLAYLIST_CACHE_MS
  );
};

export const searchVideos = async (query: unknown, pageToken: unknown): Promise<YouTubeVideoPage> => {
  const apiKey = await youtubeConfigurationRequired();
  const normalizedQuery = typeof query === 'string' ? normalizeWhitespace(query) : '';
  if (normalizedQuery.length < 2 || normalizedQuery.length > 100) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'The search term must contain between 2 and 100 characters');
  }
  const token = requestedPageToken(pageToken);
  const key = `search:${normalizedQuery.toLocaleLowerCase('de-DE')}:${token || 'first'}`;
  const existing = cachedPage(key);
  if (existing) return existing;

  const result = await youtubeRequest<SearchResponse>(apiKey, 'search', {
    part: 'snippet',
    q: normalizedQuery,
    type: 'video',
    maxResults: '12',
    safeSearch: 'strict',
    videoEmbeddable: 'true',
    videoSyndicated: 'true',
    relevanceLanguage: 'de',
    regionCode: 'DE',
    ...(token ? { pageToken: token } : {}),
  });
  const videos = (result.items || []).flatMap((item) => {
    const videoId = item.id?.videoId;
    if (typeof videoId !== 'string' || !VIDEO_ID_PATTERN.test(videoId)) return [];
    return [
      {
        videoId,
        title: safeText(item.snippet?.title, 'Unbenanntes Video'),
        channelName: safeText(item.snippet?.channelTitle, 'YouTube', 120),
        thumbnailUrl: thumbnailUrl(item.snippet),
      },
    ];
  });
  return storePage(key, { videos, nextPageToken: nextPageToken(result.nextPageToken) }, SEARCH_CACHE_MS);
};


export type YouTubePlaylistPage = {
  results: Array<{ playlistId: string; name: string; owner: string }>;
  nextPageToken: string | null;
};
const playlistSearchCache = new Map<string, { expiresAt: number; value: YouTubePlaylistPage }>();

export const searchPlaylists = async (query: unknown, pageToken: unknown): Promise<YouTubePlaylistPage> => {
  const apiKey = await providerKey('youtube');
  if (!apiKey) {
    throw new ApiError(httpStatus.SERVICE_UNAVAILABLE, 'Die Playlist-Suche ist noch nicht eingerichtet. Sie können weiterhin einen YouTube-Link hinzufügen.');
  }
  const q = typeof query === 'string' ? query.trim() : '';
  if (q.length < 2 || q.length > 100) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Der Suchbegriff muss zwischen 2 und 100 Zeichen enthalten.');
  }
  const token = requestedPageToken(pageToken);
  const key = JSON.stringify([q, token]);
  const cached = playlistSearchCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const response = await youtubeRequest<SearchResponse>(apiKey, 'search', {
    part: 'snippet', q, type: 'playlist', maxResults: '12',
    relevanceLanguage: 'de', regionCode: 'DE',
    ...(token ? { pageToken: token } : {}),
  });
  if (!Array.isArray(response.items)) throw new ApiError(httpStatus.BAD_GATEWAY, 'YouTube hat eine ungültige Suchantwort geliefert.');
  const seen = new Set<string>();
  const results = response.items.flatMap(item => {
    const id = item?.id?.playlistId;
    if (typeof id !== 'string' || !PLAYLIST_ID_PATTERN.test(id) || seen.has(id)) return [];
    seen.add(id);
    return [{ playlistId: id, name: safeText(item.snippet?.title, 'Unbenannte Playlist', 160), owner: safeText(item.snippet?.channelTitle, 'YouTube', 120) }];
  });
  const value = { results, nextPageToken: nextPageToken(response.nextPageToken) };
  playlistSearchCache.set(key, { value, expiresAt: Date.now() + SEARCH_CACHE_MS });
  if (playlistSearchCache.size > 200) playlistSearchCache.delete(playlistSearchCache.keys().next().value!);
  return value;
};
