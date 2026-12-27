import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const organization = z.object({
  organizationId: objectId,
  organizationName: z.string(),
});
const user = z.object({
  organizationId: objectId,
  userId: objectId,
  userName: z.string(),
});
const connectedStatus = z.object({
  connected: z.literal(true),
  organizationId: objectId,
  organizationName: z.string(),
  patientId: objectId,
  patientName: z.string(),
  deviceId: objectId.optional(),
  deviceName: z.string().optional(),
  connectedAt: z.string().datetime().nullable(),
});
const disconnectedStatus = z.object({ connected: z.literal(false) });

export const anaboxParamsSchema = { params: z.object({ patientId: objectId }) };
export const connectAnaboxSchema = {
  params: z.object({ patientId: objectId }),
  body: z.object({
    organization: objectId,
    apiKey: z.string().trim().min(32).max(512).regex(/^\S+$/, 'API key must not contain spaces'),
    externalOrganizationId: objectId.optional(),
    externalUserId: objectId.optional(),
  }),
};
export const anaboxStatusSchema = z.union([
  connectedStatus,
  disconnectedStatus.extend({
    organizations: organization.array().optional(),
    users: user.array().optional(),
  }),
]);
export const anaboxMedicationPlanSchema = z.object({
  connection: connectedStatus,
  entries: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      amount: z.number(),
      unit: z.string().nullable(),
      date: z.string().datetime().nullable(),
      timeCategory: z.string(),
      emptyStomach: z.boolean(),
      instruction: z.string().nullable(),
      reason: z.string().nullable(),
      manufacturer: z.string().nullable(),
      recurrence: z.record(z.string(), z.unknown()).nullable(),
    }),
  ),
});
