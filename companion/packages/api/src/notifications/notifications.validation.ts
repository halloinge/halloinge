import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi'; import { z } from 'zod'; import { zPagination, zGet, zObjectId, zPatchBody, zUpdate, zDelete } from '@internetderdinge/api';
extendZodWithOpenApi(z);

export const createNotificationSchema = {
  body: z
    .object({
      name: z.string().openapi({ example: 'New Notification', description: 'Name of the notification' }).optional(),
      conditions: z.array(z.any()).openapi({ description: 'Conditions for triggering the notification' }).optional(),
      actions: z.array(z.any()).openapi({ description: 'Actions to perform when notification fires' }).optional(),
      organization: zObjectId.openapi({ description: 'ID of the organization' }).optional(),
    })
    .openapi('CreateNotificationBody'),
};

export const queryNotificationsSchema = {
  ...zPagination,
  query: zPagination.query.extend({
    name: z.string().openapi({ description: 'Filter by notification name' }).optional(),
    role: z.string().openapi({ description: 'Filter by user role' }).optional(),
  }),
};

export const getNotificationSchema = zGet('notificationId');

export const updateNotificationSchema = {
  ...zUpdate('notificationId'),
  body: zPatchBody({
    name: z.string().openapi({ example: 'Renamed Notification', description: 'New name' }).optional(),
    conditions: z.array(z.any()).openapi({ description: 'Updated conditions array' }).optional(),
    actions: z.array(z.any()).openapi({ description: 'Updated actions array' }).optional(),
    organization: zObjectId.openapi({ description: 'Updated organization ID' }).optional(),
  }).openapi('UpdateNotificationBody'),
};

export const deleteNotificationSchema = zDelete('notificationId');

export const testNotificationSchema = {
  /* body: z
    .object({
      title: z.string().openapi({ example: 'Test Notification', description: 'Title of the test notification' }),
      message: z.string().openapi({ example: 'This is a test notification message', description: 'Message content' }),
      type: z.enum(['info', 'warning', 'error', 'success']).openapi({
        example: 'info',
        description: 'Type of the notification',
      }),
    })
    .openapi('TestNotificationBody'), */
};
