import { Router } from 'express';
import { auth, buildRouterAndDocs, validateAdmin, validateOrganization } from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
import * as controller from './storageUsage.controller.js';
import {
  organizationStorageParamsSchema,
  organizationStorageResponseSchema,
  updateOrganizationStorageLimitSchema,
} from './storageUsage.schemas.js';

export const storageUsageRouteSpecs: RouteSpec[] = [
  {
    method: 'get',
    path: '/organizations/:organizationId',
    validate: [auth('getUsers'), validateOrganization],
    requestSchema: organizationStorageParamsSchema,
    responseSchema: organizationStorageResponseSchema,
    handler: controller.getOrganizationStorageUsage,
    summary: 'Get organization media storage usage and limit',
  },
  {
    method: 'put',
    path: '/organizations/:organizationId/limit',
    validate: [auth('manageUsers'), validateAdmin, validateOrganization],
    requestSchema: updateOrganizationStorageLimitSchema,
    responseSchema: organizationStorageResponseSchema,
    handler: controller.updateOrganizationStorageLimit,
    summary: 'Set the organization media storage limit',
  },
];

const router = Router();
buildRouterAndDocs(router, storageUsageRouteSpecs, '/storage-usage', ['Storage Usage']);

export default router;
