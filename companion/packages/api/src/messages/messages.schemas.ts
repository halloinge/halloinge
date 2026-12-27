import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { zObjectId } from '@internetderdinge/api';

extendZodWithOpenApi(z);

export const messageResponseSchema = z.object({
  id: zObjectId.openapi({ description: 'Message ObjectId' }),
  name: z.string().openapi({ description: 'Name of the message' }),
  conditions: z.array(z.any()).openapi({ description: 'List of conditions attached to the message' }),
  actions: z.array(z.any()).openapi({ description: 'List of actions attached to the message' }),
  organization: zObjectId.optional().openapi({ description: 'Organization ObjectId' }),
  status: z.string().openapi({ description: 'Current status of the message' }),
  createdAt: z.string().openapi({
    format: 'date-time',
    description: 'When the message was created',
  }),
  updatedAt: z.string().openapi({
    format: 'date-time',
    description: 'When the message was last updated',
  }),
});
