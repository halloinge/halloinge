import { Router } from 'express';
import { auth, buildRouterAndDocs, validateOrganization, validateOrganizationUpdate } from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
import { deviceApiKeyAuth } from '../devices/deviceAuth.middleware.js';
import * as controller from './aiUsage.controller.js';
import {
  createDeviceReservationSchema,
  genericAiUsageResponse,
  organizationUsageParamsSchema,
  reservationParamsSchema,
  settleDeviceReservationSchema,
  updateBudgetSchema,
} from './aiUsage.schemas.js';

export const aiUsageRouteSpecs: RouteSpec[] = [
  {
    method: 'get',
    path: '/organizations/:organizationId',
    validate: [auth('getUsers'), validateOrganization],
    requestSchema: organizationUsageParamsSchema,
    responseSchema: genericAiUsageResponse,
    handler: controller.getOrganizationUsage,
    summary: 'Get organization AI token usage and budgets',
  },
  {
    method: 'put',
    path: '/organizations/:organizationId/budget',
    validate: [auth('manageUsers'), validateOrganization, validateOrganizationUpdate],
    requestSchema: updateBudgetSchema,
    responseSchema: genericAiUsageResponse,
    handler: controller.updateOrganizationBudget,
    summary: 'Set fixed daily and monthly organization AI budgets',
  },
  {
    method: 'post',
    path: '/device/reservations',
    validate: [deviceApiKeyAuth],
    requestSchema: createDeviceReservationSchema,
    responseSchema: genericAiUsageResponse,
    handler: controller.createDeviceReservation,
    summary: 'Reserve organization budget before a paired-device AI request',
  },
  {
    method: 'post',
    path: '/device/reservations/:reservationId/settle',
    validate: [deviceApiKeyAuth],
    requestSchema: settleDeviceReservationSchema,
    responseSchema: genericAiUsageResponse,
    handler: controller.settleDeviceReservation,
    summary: 'Settle a paired-device AI budget reservation with actual usage',
  },
  {
    method: 'delete',
    path: '/device/reservations/:reservationId',
    validate: [deviceApiKeyAuth],
    requestSchema: reservationParamsSchema,
    responseSchema: genericAiUsageResponse,
    handler: controller.releaseDeviceReservation,
    summary: 'Release an unused paired-device AI budget reservation',
  },
];

const router = Router();
buildRouterAndDocs(router, aiUsageRouteSpecs, '/ai-usage', ['AI Usage']);

export default router;
