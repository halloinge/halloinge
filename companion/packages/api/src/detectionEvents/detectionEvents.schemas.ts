import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const eventType = z.enum([
  'medication_intake',
  'fall',
  'walking_speed',
  'sleep_wake',
  'prolonged_inactivity',
  'night_wandering',
]);
const evidenceMetadata = z.object({
  id: objectId,
  contentType: z.string(),
  size: z.number().int().positive(),
  capturedAt: z.string().datetime(),
  sourceFrameIndex: z.number().int().nonnegative(),
  relevance: z.number().min(0).max(1),
});
export const detectionAiUsageSchema = z.object({
  provider: z.string().trim().min(1).max(40),
  model: z.string(),
  serviceTier: z.string(),
  inputTokens: z.number().int().nonnegative(),
  cachedInputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  reasoningTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  cost: z.object({
    currency: z.enum(['USD', 'EUR']),
    inputUsd: z.number().nonnegative().optional(),
    cachedInputUsd: z.number().nonnegative().optional(),
    outputUsd: z.number().nonnegative().optional(),
    totalUsd: z.number().nonnegative().optional(),
    totalEur: z.number().nonnegative().optional(),
    estimated: z.boolean(),
    pricing: z.record(z.string(), z.any()),
  }),
});
export const detectionEventResponse = z.object({
  id: objectId,
  runId: z.string(),
  schemaVersion: z.number().int(),
  type: eventType,
  trigger: z.string(),
  status: z.enum(['confirmed', 'probable', 'uncertain', 'not_detected', 'failed']),
  patient: objectId,
  device: objectId,
  organization: objectId.optional(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  localConfidence: z.number().nullable(),
  aiConfidence: z.number().nullable(),
  summary: z.string(),
  aiUsage: detectionAiUsageSchema.nullable(),
  aiResult: z.record(z.string(), z.any()),
  debug: z.record(z.string(), z.any()),
  evidence: z.array(evidenceMetadata),
  feedback: z
    .object({
      rating: z.enum(['correct', 'incorrect']),
      note: z.string(),
      updatedAt: z.string().datetime(),
    })
    .nullable(),
  createdAt: z.string().datetime().optional(),
});

export const listDetectionEventsSchema = {
  params: z.object({ patientId: objectId }),
  query: z.object({ type: eventType.optional(), limit: z.coerce.number().int().min(1).max(200).optional() }),
};
export const listDetectionEventsResponse = z.object({ results: z.array(detectionEventResponse) });
export const evidenceFrameParamsSchema = {
  params: z.object({ patientId: objectId, eventId: objectId, frameId: objectId }),
};
export const feedbackSchema = {
  params: z.object({ patientId: objectId, eventId: objectId }),
  body: z.object({
    rating: z.enum(['correct', 'incorrect']),
    note: z.string().trim().max(1000).optional(),
  }),
};
