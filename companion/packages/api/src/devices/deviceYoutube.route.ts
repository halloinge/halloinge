import { Router } from 'express';
import { buildRouterAndDocs, type RouteSpec } from '@internetderdinge/api';
import { deviceApiKeyAuth } from './deviceAuth.middleware.js';
import * as deviceYoutubeController from './deviceYoutube.controller.js';
import {
  youtubePlaylistVideosSchema,
  youtubeSearchSchema,
  youtubeStatusResponseSchema,
  youtubeVideoPageResponseSchema,
} from './deviceYoutube.schemas.js';

export const deviceYoutubeRouteSpecs: RouteSpec[] = [
  {
    method: 'get',
    path: '/status',
    validate: [deviceApiKeyAuth],
    responseSchema: youtubeStatusResponseSchema,
    handler: deviceYoutubeController.youtubeStatus,
    summary: 'Get YouTube configuration status for the paired device',
  },
  {
    method: 'get',
    path: '/playlists/:playlistId/videos',
    validate: [deviceApiKeyAuth],
    requestSchema: youtubePlaylistVideosSchema,
    responseSchema: youtubeVideoPageResponseSchema,
    handler: deviceYoutubeController.listYouTubePlaylistVideos,
    summary: 'List enabled YouTube playlist videos for the paired device',
  },
  {
    method: 'get',
    path: '/search',
    validate: [deviceApiKeyAuth],
    requestSchema: youtubeSearchSchema,
    responseSchema: youtubeVideoPageResponseSchema,
    handler: deviceYoutubeController.searchYouTubeVideos,
    summary: 'Search YouTube videos for the paired device',
  },
];

const router = Router();
buildRouterAndDocs(router, deviceYoutubeRouteSpecs, '/devices/youtube', ['Devices']);

export default router;
