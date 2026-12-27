import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { zObjectId, zPagination } from '@internetderdinge/api';

extendZodWithOpenApi(z);

export const queryAdminMessagesSchema = {
  ...zPagination,
  query: zPagination.query.extend({
    q: z.string().optional().openapi({ description: 'Search by message id, kind, status, patient, organization, or user id' }),
    sortBy: z.string().optional().openapi({ description: 'Sort order' }),
    organization: zObjectId.optional().openapi({ description: 'Filter by organization ObjectId' }),
    auth0User: z.string().optional().openapi({ description: 'Filter by auth0 user id' }),
    deliveryStatus: z.string().optional().openapi({ description: 'Filter by delivery status' }),
  }),
};
