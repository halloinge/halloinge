import { Router } from 'express';
import {
  createNotificationSchema,
  updateNotificationSchema,
  queryNotificationsSchema,
  getNotificationSchema,
  deleteNotificationSchema,
} from './notifications.validation.js';
import { notificationResponseSchema } from './notifications.schemas.js';
import {
  createEntry,
  queryNotificationsByUser,
  getEntry,
  updateEntry,
  deleteEntry,
} from './notifications.controller.js';
import { auth, buildRouterAndDocs, validateCurrentUser } from '@internetderdinge/api';
import type { RouteSpec } from '@internetderdinge/api';
export const notificationsRouteSpecs: RouteSpec[] = [
  {
    method: 'post',
    path: '/',
    validate: [auth('manageUsers')],
    requestSchema: createNotificationSchema,
    responseSchema: notificationResponseSchema,
    privateDocs: true,
    handler: createEntry,
    summary: 'Create a new notification entry',
  },
  {
    method: 'get',
    path: '/',
    validate: [auth('getUsers'), validateCurrentUser],
    requestSchema: queryNotificationsSchema,
    responseSchema: notificationResponseSchema.array(),
    privateDocs: true,
    handler: queryNotificationsByUser,
    summary: 'Query notifications by user',
  },
  {
    method: 'get',
    path: '/:notificationId',
    validate: [auth('getUsers')],
    requestSchema: getNotificationSchema,
    responseSchema: notificationResponseSchema,
    privateDocs: true,
    handler: getEntry,
    summary: 'Get a notification by ID',
  },
  {
    method: 'patch',
    path: '/:notificationId',
    validate: [auth('manageUsers')],
    requestSchema: updateNotificationSchema,
    responseSchema: notificationResponseSchema,
    privateDocs: true,
    handler: updateEntry,
    summary: 'Update a notification by ID',
  },
  {
    method: 'delete',
    path: '/:notificationId',
    validate: [auth('manageUsers')],
    requestSchema: deleteNotificationSchema,
    responseSchema: notificationResponseSchema,
    privateDocs: true,
    handler: deleteEntry,
    summary: 'Delete a notification by ID',
  },
];

const router: Router = Router();
buildRouterAndDocs(router, notificationsRouteSpecs, '/notifications', ['Notifications']);

export default router;
