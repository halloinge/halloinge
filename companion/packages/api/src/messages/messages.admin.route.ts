import { auth, validateAdmin } from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
import { getEntriesAdmin } from './messages.admin.controller.js';
import { messageResponseSchema } from './messages.schemas.js';
import { queryAdminMessagesSchema } from './messages.admin.validation.js';

export const adminMessagesRouteSpec: RouteSpec = {
  method: 'get',
  path: '/admin',
  validate: [auth('manageUsers'), validateAdmin],
  requestSchema: queryAdminMessagesSchema,
  responseSchema: messageResponseSchema.array(),
  privateDocs: true,
  handler: getEntriesAdmin,
  summary: 'Query all messages for admin',
};
