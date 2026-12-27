import { z } from 'zod';

export const analyseVideoResponse = z.object({
  probability: z.number().optional(),
  answer: z.string().optional(),
  reason: z.string(),
});

export const generateTextResponse = z.object({ text: z.string() });

const medicationPlanCalendarPayloadSchema = z.object({
  patient: z.string(),
  date: z.string(),
  timeCategory: z.string(),
  rrule: z
    .object({
      freq: z.string().optional(),
      interval: z.number().optional(),
      byweekday: z.array(z.number()).optional(),
      dtstart: z.string().optional(),
      until: z.string().optional(),
      exclude: z.array(z.string()).optional(),
    })
    .optional(),
  amount: z.number(),
  emptyStomach: z.boolean().optional(),
  instruction: z.string().optional(),
  unit: z.string().optional(),
});

const editableCalendarEntrySchema = z.object({
  id: z.string(),
  medicationName: z.string(),
  medicationId: z.string().optional(),
  abdaMedication: z.string().optional(),
  date: z.string(),
  startDate: z.string(),
  time: z.string(),
  timeCategory: z.string(),
  amount: z.number().optional(),
  unit: z.string().optional(),
  emptyStomach: z.boolean().optional(),
  instruction: z.string().optional(),
  rrule: medicationPlanCalendarPayloadSchema.shape.rrule,
  display: z.object({
    time: z.string(),
    repeat: z.string(),
    weekdays: z.array(z.number()).optional(),
    startDate: z.string(),
    endDate: z.string().optional(),
  }),
});

const interactionCheckResultSchema = z.object({
  enabled: z.boolean().optional(),
  summary: z.string(),
  checkedMedicationNames: z.array(z.string()).optional(),
  items: z
    .array(
      z.object({
        severity: z.enum(['info', 'low', 'medium', 'high']).optional(),
        medicationNames: z.array(z.string()).optional(),
        issue: z.string(),
        recommendation: z.string().optional().nullable(),
      }),
    )
    .optional(),
  disclaimer: z.string().optional(),
});

export const medicationPlanPreviewResponse = z.object({
  patient: z.string(),
  organization: z.string(),
  timezone: z.string(),
  sourceText: z.string(),
  generatedAt: z.string(),
  currentCalendarEntries: z.array(editableCalendarEntrySchema).optional(),
  items: z.array(
    z.object({
      operation: z.enum(['create', 'update', 'delete']).optional(),
      calendarEntryId: z.string().optional(),
      currentCalendarEntry: editableCalendarEntrySchema.optional(),
      medicationName: z.string(),
      existingMedicationId: z.string().optional(),
      medicationPayload: z
        .object({
          title: z.string(),
          organization: z.string(),
          meta: z.record(z.string(), z.any()),
        })
        .optional(),
      calendarPayload: medicationPlanCalendarPayloadSchema.optional(),
      display: z.object({
        time: z.string(),
        repeat: z.string(),
        weekdays: z.array(z.number()).optional(),
        startDate: z.string(),
        endDate: z.string().optional(),
      }),
    }),
  ),
  interactionCheck: interactionCheckResultSchema.optional(),
  warnings: z.array(z.string()),
  questions: z.array(z.string()),
});

export const medicationPlanApplyResponse = z.object({
  createdMedicationIds: z.array(z.string()),
  reusedMedicationIds: z.array(z.string()),
  createdCalendarEntryIds: z.array(z.string()),
  updatedCalendarEntryIds: z.array(z.string()).optional(),
  deletedCalendarEntryIds: z.array(z.string()).optional(),
});
