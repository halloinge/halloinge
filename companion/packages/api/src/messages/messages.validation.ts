import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { zPagination, zGet, zObjectId, zPatchBody, zUpdate, zDelete } from '@internetderdinge/api';

extendZodWithOpenApi(z);

export const createEntrySchema = {
  body: z
    .object({
      name: z.string().openapi({ example: 'My Entry', description: 'The name of the entry' }),
      conditions: z.array(z.any()).openapi({ description: 'List of conditions' }),
      actions: z.array(z.any()).openapi({ description: 'List of actions' }),
      organization: zObjectId.openapi({ description: 'Organization ObjectId' }).optional(),
    })
    .strict(),
};

export const queryMessagesSchema = {
  ...zPagination,
  query: zPagination.query.extend({
    name: z.string().optional().openapi({ description: 'Filter by user name' }),
    role: z.string().optional().openapi({ description: 'Filter by user role' }),
    sortBy: z.string().optional().openapi({ description: 'Sort order' }),
    organization: zObjectId.optional().openapi({ description: 'Filter by organization ObjectId' }),
  }),
};

export const statusMessageSchema = {
  body: z
    .object({
      status: z.string().openapi({ example: 'active', description: 'New status value' }),
    })
    .strict(),
};

export const getMessageSchema = zGet('messageId');

export const updateEntrySchema = {
  ...zUpdate('messageId'),
  body: zPatchBody({
    name: z.string().optional().openapi({ description: 'The name of the entry' }),
    conditions: z.array(z.any()).optional().openapi({ description: 'List of conditions' }),
    actions: z.array(z.any()).optional().openapi({ description: 'List of actions' }),
    organization: zObjectId.optional().openapi({ description: 'Organization ObjectId' }),
  }),
};

export const deleteMessageSchema = zDelete('messageId');
