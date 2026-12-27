import { Router } from 'express';
import { auth, buildRouterAndDocs, type RouteSpec } from '@internetderdinge/api';
import { validateAppsPatient } from '../apps/apps.middleware.js';
import { getEvidenceFrame, listDetectionEvents, updateFeedback } from './detectionEvents.controller.js';
import {
  detectionEventResponse,
  evidenceFrameParamsSchema,
  feedbackSchema,
  listDetectionEventsResponse,
  listDetectionEventsSchema,
} from './detectionEvents.schemas.js';

export const detectionEventsRouteSpecs: RouteSpec[] = [
  {
    method: 'get',
    path: '/patients/:patientId',
    validate: [auth('getUsers'), validateAppsPatient],
    requestSchema: listDetectionEventsSchema,
    responseSchema: listDetectionEventsResponse,
    handler: listDetectionEvents,
    summary: 'List background detection events for a patient',
  },
  {
    method: 'get',
    path: '/patients/:patientId/:eventId/frames/:frameId',
    validate: [auth('getUsers'), validateAppsPatient],
    requestSchema: evidenceFrameParamsSchema,
    handler: getEvidenceFrame,
    summary: 'Get one evidence frame for a detection event',
  },
  {
    method: 'post',
    path: '/patients/:patientId/:eventId/feedback',
    validate: [auth('manageUsers'), validateAppsPatient],
    requestSchema: feedbackSchema,
    responseSchema: detectionEventResponse,
    handler: updateFeedback,
    summary: 'Mark a detection event as correct or incorrect',
  },
];

const router = Router();
buildRouterAndDocs(router, detectionEventsRouteSpecs, '/detection-events', ['Detection Events']);
export default router;
