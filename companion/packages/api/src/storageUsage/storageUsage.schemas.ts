import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');

export const organizationStorageParamsSchema = {
  params: z.object({ organizationId: objectId }),
};

export const updateOrganizationStorageLimitSchema = {
  ...organizationStorageParamsSchema,
  body: z.object({ limitMegabytes: z.number().int().min(1).max(1_000_000) }),
};

export const organizationStorageResponseSchema = z.object({
  organization: objectId,
  usedBytes: z.number().int().nonnegative(),
  limitBytes: z.number().int().positive(),
  remainingBytes: z.number().int().nonnegative(),
  percentUsed: z.number().min(0).max(100),
  full: z.boolean(),
});
