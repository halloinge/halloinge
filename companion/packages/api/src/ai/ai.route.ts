import { Router } from 'express';
import { buildRouterAndDocs, validateAiRole, auth } from '@internetderdinge/api';
import { analyseVideoSchema, getAiByDeviceIdRequestSchema, postLogAiRequestSchema } from './ai.validation.js';
import { analyseVideoResponse } from './ai.schemas.js';
import { analyseVideo, getAiByDeviceId, logAiRequest } from './ai.controller.js';
import type { RouteSpec } from '@internetderdinge/api';
export const aiRouteSpecs: RouteSpec[] = [
  {
    method: 'post',
    path: '/:deviceId',
    validate: [auth('mangeUsers'), validateAiRole],
    requestSchema: analyseVideoSchema,
    responseSchema: analyseVideoResponse,
    handler: analyseVideo,
    summary: 'Analyse a video',
  },
  {
    method: 'get',
    path: '/',
    validate: [auth('getUsers'), validateAiRole],
    requestSchema: getAiByDeviceIdRequestSchema,
    responseSchema: analyseVideoResponse,
    handler: getAiByDeviceId,
    summary: 'Get a ai by deviceId',
    description: 'Retrieve detailed information for the device identified by its ID.',
  },

  {
    method: 'post',
    path: '/log/:deviceId',
    validate: [auth('mangeUsers'), validateAiRole],
    requestSchema: postLogAiRequestSchema,
    responseSchema: analyseVideoResponse,
    handler: logAiRequest,
    summary: 'Log AI request',
    description: 'Log an AI request with type, deviceId, and meta information.',
  },
];

const router: Router = Router();

buildRouterAndDocs(router, aiRouteSpecs, '/ai', ['AI']);

export default router;
