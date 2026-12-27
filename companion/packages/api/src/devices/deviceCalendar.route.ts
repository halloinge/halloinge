import { Router } from 'express';
import { buildRouterAndDocs, validateZod } from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
import { deviceApiKeyAuthOrSkip } from './deviceAccess.middleware.js';
import * as deviceAccessController from './deviceAccess.controller.js';
import { relatedCalendarListSchema, relatedCalendarUpdateSchema } from './deviceCalendar.schemas.js';

export const deviceCalendarRouteSpecs: RouteSpec[] = [
  {
    method: 'get',
    path: '/',
    validateWithRequestSchema: [deviceApiKeyAuthOrSkip, validateZod(relatedCalendarListSchema)],
    requestSchema: relatedCalendarListSchema,
    handler: deviceAccessController.listRelatedCalendars,
    privateDocs: true,
    summary: 'List calendar entries for the paired device patient',
  },
  {
    method: 'post',
    path: '/:calendarId',
    validateWithRequestSchema: [deviceApiKeyAuthOrSkip, validateZod(relatedCalendarUpdateSchema)],
    requestSchema: relatedCalendarUpdateSchema,
    handler: deviceAccessController.updateRelatedCalendar,
    privateDocs: true,
    summary: 'Update a calendar entry for the paired device patient',
  },
];

const router = Router();
buildRouterAndDocs(router, deviceCalendarRouteSpecs, '/calendars', ['Calendars']);

export default router;
