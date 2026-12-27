import { isIP } from 'node:net';
import { z } from 'zod';
import {
  MAX_PUBLIC_CALENDAR_FILTER_KEY_LENGTH,
  MAX_PUBLIC_CALENDAR_URL_LENGTH,
  PUBLIC_CALENDAR_FILTER_KEY_PATTERN,
} from './calendarSettings.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const revision = z.string().uuid();
const filterKey = z
  .string()
  .trim()
  .min(1)
  .max(MAX_PUBLIC_CALENDAR_FILTER_KEY_LENGTH)
  .regex(PUBLIC_CALENDAR_FILTER_KEY_PATTERN, 'Invalid public calendar filter key');
const publicUrl = z
  .string()
  .trim()
  .max(MAX_PUBLIC_CALENDAR_URL_LENGTH)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      (!url.port || url.port === '443') &&
      !url.username &&
      !url.password &&
      !url.hostname.startsWith('[') &&
      isIP(url.hostname) === 0
    );
  }, 'Public calendar URL must use HTTPS on port 443 with a DNS hostname')
  .meta({ format: 'uri', writeOnly: true, description: 'Write-only public iCalendar feed URL' });

export const publicFeedParamsSchema = { params: z.object({ patientId: objectId }) };
export const disconnectPublicFeedSchema = {
  params: z.object({ patientId: objectId }),
  body: z.object({ expectedRevision: revision }),
};
export const connectPublicFeedSchema = {
  params: z.object({ patientId: objectId }),
  body: z.object({
    organization: objectId,
    url: publicUrl.optional(),
    filterKey: filterKey.nullable().optional(),
    expectedRevision: revision.nullable().optional(),
  }),
};
export const refreshPublicFeedSchema = {
  params: z.object({ patientId: objectId }),
  body: z.object({ organization: objectId }),
};
export const publicFeedStatusSchema = z.object({
  configured: z.boolean(),
  revision: revision.nullable(),
  host: z.string().nullable(),
  filterKey: filterKey.nullable(),
  status: z.enum(['disabled', 'ok', 'stale', 'error']),
  eventCount: z.number().int().min(0),
  lastSyncedAt: z.string().datetime().nullable(),
  errorCode: z.enum(['FETCH_FAILED', 'INVALID_FEED']).optional(),
});
