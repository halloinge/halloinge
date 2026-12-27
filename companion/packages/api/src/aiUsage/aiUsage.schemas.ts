import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const provider = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9._-]*$/i);
const model = z.string().trim().min(1).max(160);

const usage = z
  .object({
    provider: provider.optional(),
    model: model.optional(),
    inputTokens: z.number().int().nonnegative().optional(),
    cachedInputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional(),
    reasoningTokens: z.number().int().nonnegative().optional(),
    totalTokens: z.number().int().nonnegative().optional(),
    durationSeconds: z.number().int().nonnegative().optional(),
    direction: z.enum(['incoming', 'outgoing']).optional(),
    cost: z
      .object({
        currency: z.enum(['EUR', 'USD']),
        totalEur: z.number().nonnegative().optional(),
        totalUsd: z.number().nonnegative().optional(),
        total: z.number().nonnegative().optional(),
        estimated: z.boolean().optional(),
        exchangeRateToEur: z.number().positive().optional(),
        pricing: z.record(z.string(), z.any()).optional(),
      })
      .passthrough(),
  })
  .passthrough();

export const organizationUsageParamsSchema = {
  params: z.object({ organizationId: objectId }),
};

export const updateBudgetSchema = {
  params: z.object({ organizationId: objectId }),
  body: z
    .object({
      dailyLimitEur: z.number().positive().max(1_000_000).nullable(),
      monthlyLimitEur: z.number().positive().max(10_000_000).nullable(),
      timeZone: z.string().trim().min(1).max(100).optional(),
      maxCallMinutes: z.number().int().min(1).max(240).optional(),
    })
    .refine(
      (value) =>
        value.dailyLimitEur == null || value.monthlyLimitEur == null || value.monthlyLimitEur >= value.dailyLimitEur,
      { message: 'The monthly limit must be greater than or equal to the daily limit' }
    ),
};

export const createDeviceReservationSchema = {
  body: z.object({
    provider,
    model,
    feature: z.string().trim().min(1).max(100),
    estimatedCostEur: z.number().nonnegative().max(1_000),
    reservationTtlSeconds: z.number().int().min(60).max(18_000).optional(),
  }),
};

export const reservationParamsSchema = {
  params: z.object({ reservationId: z.string().uuid() }),
};

export const settleDeviceReservationSchema = {
  ...reservationParamsSchema,
  body: z.object({ usage, occurredAt: z.string().datetime().optional() }),
};

export const genericAiUsageResponse = z.record(z.string(), z.any());
