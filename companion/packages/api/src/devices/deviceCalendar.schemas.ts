import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const optionalScopeQuery = {
  patient: objectId.optional(),
  organization: objectId.optional(),
};

const rruleSchema = z.object({
  freq: z.string().trim().min(1).max(32).optional(),
  interval: z.number().int().positive().max(365).optional(),
  byweekday: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  dtstart: z.string().datetime().optional(),
  until: z.string().datetime().optional(),
  exclude: z.array(z.string().datetime()).max(1000).optional(),
});

export const relatedCalendarListSchema = {
  query: z.object({
    ...optionalScopeQuery,
    limit: z.string().regex(/^\d+$/).optional(),
    page: z.string().regex(/^\d+$/).optional(),
    sortBy: z
      .enum(['date:asc', 'date:desc', 'createdAt:asc', 'createdAt:desc', 'updatedAt:asc', 'updatedAt:desc'])
      .optional(),
  }),
};

export const relatedCalendarUpdateSchema = {
  params: z.object({ calendarId: objectId }),
  body: z.object({
    patient: objectId.optional(),
    organization: objectId.optional(),
    date: z.string().datetime().optional(),
    timeCategory: z.string().trim().min(1).max(64).optional(),
    instruction: z.string().trim().max(1000).optional(),
    amount: z.number().nonnegative().optional(),
    unit: z.string().trim().max(64).optional(),
    emptyStomach: z.boolean().optional(),
    rrule: rruleSchema.optional(),
  }),
};
