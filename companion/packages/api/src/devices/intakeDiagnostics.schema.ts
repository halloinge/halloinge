import { z } from 'zod';

const scalar = z.union([z.string().max(20000), z.number().finite(), z.boolean(), z.null()]);
const values = z.record(z.string().max(100), scalar);

export const intakeDiagnosticsSchema = z.object({
  runId: z.string().max(150),
  completedAt: z.string().datetime(),
  processingDurationMs: z.number().nonnegative(),
  algorithm: values,
  result: z.record(z.string().max(100), z.union([scalar, z.array(z.string().max(20000)).max(100)])),
  logs: z
    .array(
      z.object({
        id: z.string().max(150),
        timestamp: z.string().datetime(),
        level: z.enum(['info', 'success', 'warning', 'error']),
        stage: z.string().max(150),
        message: z.string().max(20000),
        details: values.optional(),
      })
    )
    .max(10000),
  frames: z
    .array(
      z.object({
        frameIndex: z.number().int().nonnegative(),
        capturedAt: z.string().datetime(),
        detectionCount: z.number().int().nonnegative().nullable(),
        error: z.string().max(20000).nullable(),
        selectedForEvidence: z.boolean(),
        score: values.nullable(),
      })
    )
    .max(10000),
});

export const intakeDiagnosticsResponseSchema = z.object({ diagnostics: intakeDiagnosticsSchema.nullable() });
