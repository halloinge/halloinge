import { z } from 'zod';

const playlistId = z.string().regex(/^[A-Za-z0-9_-]{10,64}$/, 'Invalid YouTube playlist ID');
const videoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/, 'Invalid YouTube video ID');
const pageToken = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/, 'Invalid YouTube page token');

const videoPageSchema = z.object({
  videos: z.array(
    z.object({
      videoId,
      title: z.string().min(1).max(180),
      channelName: z.string().min(1).max(120),
      thumbnailUrl: z.string().url().nullable(),
    })
  ),
  nextPageToken: pageToken.nullable(),
});

export const youtubeStatusResponseSchema = z.object({
  configured: z.boolean(),
  defaultPlaylists: z.array(z.object({ playlistId, name: z.string().min(1).max(160) })),
});
export const youtubeRecommendationsResponseSchema = z.object({
  playlists: youtubeStatusResponseSchema.shape.defaultPlaylists,
});
export const youtubePlaylistVideosSchema = {
  params: z.object({ playlistId }),
  query: z.object({ pageToken: pageToken.optional() }),
};
export const youtubeSearchSchema = {
  query: z.object({
    q: z.string().min(2).max(100),
    pageToken: pageToken.optional(),
  }),
};
export const youtubeVideoPageResponseSchema = videoPageSchema;
