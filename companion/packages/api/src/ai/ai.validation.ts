import { z } from 'zod';
import { zPagination } from '@internetderdinge/api';
import { detectionAiUsageSchema } from '../detectionEvents/detectionEvents.schemas.js';

export const analyseVideoSchema = {
  params: z.object({
    deviceId: z.string(),
  }),
  body: z.object({
    detect: z.string().optional(),
    images: z.array(z.any()).optional(),
  }),
};

export const generateAudioSchema = {
  body: z.object({
    text: z.string(),
  }),
};

export const generateTextSchema = {
  body: z.object({
    audio: z.string(),
  }),
};

export const audioStreamSchema = {
  body: z.object({
    audio: z.string(),
  }),
};

export const getAiByDeviceIdRequestSchema = {
  ...zPagination,
  query: zPagination.query.extend({
    device: z.string(),
  }),
};

export const postLogAiRequestSchema = {
  params: z.object({
    deviceId: z.string(),
  }),
  body: z.object({
    type: z.string(),
    meta: z.any().optional(),
    calendarEntries: z.array(z.string()).optional(),
    patient: z.string().optional(),
    organization: z.string().optional(),
    event: z
      .object({
        schemaVersion: z.literal(1),
        runId: z.string().min(1).max(200),
        type: z.enum([
          'medication_intake',
          'fall',
          'walking_speed',
          'sleep_wake',
          'prolonged_inactivity',
          'night_wandering',
        ]),
        trigger: z.string().min(1).max(200),
        startedAt: z.string().datetime(),
        endedAt: z.string().datetime(),
        status: z.enum(['confirmed', 'probable', 'uncertain', 'not_detected', 'failed']),
        localConfidence: z.number().min(0).max(1).nullable(),
        aiConfidence: z.number().min(0).max(1).nullable(),
        summary: z.string().max(4000),
        aiUsage: detectionAiUsageSchema.nullable().optional(),
        evidence: z
          .array(
            z.object({
              dataUrl: z.string().max(2_100_000),
              capturedAt: z.string().datetime(),
              sourceFrameIndex: z.number().int().nonnegative(),
              relevance: z.number().min(0).max(1),
            })
          )
          .max(6),
        aiResult: z.record(z.string(), z.any()),
        debug: z.record(z.string(), z.any()),
      })
      .optional(),
  }),
};

export const dryRunMedicationPlanSchema = {
  body: z.object({
    text: z.string().min(3),
    patient: z.string(),
    organization: z.string(),
    useBetterModel: z.boolean().optional(),
    useInteractionCheck: z.boolean().optional(),
  }),
};

export const applyMedicationPlanSchema = {
  body: z.object({
    patient: z.string(),
    organization: z.string(),
    plan: z.any(),
  }),
};

/*import Joi from 'joi';
import type { ObjectSchema } from 'joi';

export interface AnalyseVideoBody {
  detect?: string;
  images?: unknown[];
}

export interface GenerateAudioBody {
  text: string;
}

export const analyseVideo: { body: ObjectSchema<AnalyseVideoBody> } = {
  body: Joi.object<AnalyseVideoBody>({
    detect: Joi.string().optional(),
    images: Joi.array().items(Joi.any()).optional(),
  }),
};

export const generateAudio: { body: ObjectSchema<GenerateAudioBody> } = {
  body: Joi.object<GenerateAudioBody>({
    text: Joi.string().required(),
  }),
};
*/
