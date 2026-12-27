import { Router } from 'express';
import { queryMessagesSchema, statusMessageSchema, getMessageSchema, deleteMessageSchema } from './messages.validation.js';
import { messageResponseSchema } from './messages.schemas.js';
import { getEntries, status as updateStatus, getEntry, deleteEntry } from './messages.controller.js';
import { adminMessagesRouteSpec } from './messages.admin.route.js';
import { auth, buildRouterAndDocs, validateQueryOrganization } from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
import { validateMessage } from '../middlewares/validateMessage.js';

export const messagesRouteSpecs: RouteSpec[] = [
  {
    method: 'get',
    path: '/',
    validate: [auth('getUsers'), validateQueryOrganization],
    requestSchema: queryMessagesSchema,
    responseSchema: messageResponseSchema.array(),
    privateDocs: true,
    handler: getEntries,
    summary: 'Query messages by user',
  },
  {
    method: 'post',
    path: '/:messageId/status',
    validate: [auth('manageUsers'), validateMessage],
    requestSchema: statusMessageSchema,
    responseSchema: messageResponseSchema,
    privateDocs: true,
    handler: updateStatus,
    summary: 'Update a message status',
  },
  adminMessagesRouteSpec,
  {
    method: 'get',
    path: '/:messageId',
    validate: [auth('getUsers'), validateMessage],
    requestSchema: getMessageSchema,
    responseSchema: messageResponseSchema,
    privateDocs: true,
    handler: getEntry,
    summary: 'Get a message by ID',
  },
  {
    method: 'delete',
    path: '/:messageId',
    validate: [auth('manageUsers'), validateMessage],
    requestSchema: deleteMessageSchema,
    responseSchema: messageResponseSchema,
    privateDocs: true,
    handler: deleteEntry,
    summary: 'Delete a message by ID',
  },
];

const router: Router = Router();
buildRouterAndDocs(router, messagesRouteSpecs, '/messages', ['Messages']);

export default router;
