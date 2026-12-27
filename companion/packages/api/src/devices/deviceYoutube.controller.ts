import type { RouteRequest as Request } from '../types/routeRequest.js';
import type { Response } from 'express';
import { catchAsync } from '@internetderdinge/api';
import * as deviceYoutubeService from './deviceYoutube.service.js';
import { DEFAULT_YOUTUBE_PLAYLISTS } from './deviceYoutube.defaults.js';

export const youtubeStatus = catchAsync(async (_req: Request, res: Response) => {
  res.set('cache-control', 'no-store').send({
    configured: await deviceYoutubeService.hasYouTubeConfiguration(),
    defaultPlaylists: DEFAULT_YOUTUBE_PLAYLISTS,
  });
});

export const listYouTubePlaylistVideos = catchAsync(async (req: Request, res: Response) => {
  const page = await deviceYoutubeService.listPlaylistVideos(
    res.locals.deviceSettings,
    req.params.playlistId,
    req.query.pageToken
  );
  res.set('cache-control', 'private, max-age=300').send(page);
});

export const searchYouTubeVideos = catchAsync(async (req: Request, res: Response) => {
  const page = await deviceYoutubeService.searchVideos(req.query.q, req.query.pageToken);
  res.set('cache-control', 'private, max-age=180').send(page);
});
