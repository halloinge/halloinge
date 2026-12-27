import { tvSettings } from './television.js';
import { z } from 'zod';

export const stations = [
  'daserste',
  'br',
  'hr',
  'mdr',
  'ndr',
  'radiobremen',
  'rbb',
  'sr',
  'swr',
  'wdr',
  'alpha',
  'arte',
  'info',
  'kika',
  'neo',
  'one',
  'phoenix',
  'tagesschau24',
  '3sat',
] as const;
export const defaultStations = ['daserste', 'mdr', 'arte'] as const;
export const stopSchema = z.object({
  name: z.string().trim().min(1).max(120),
  id: z.string().regex(/^[a-zA-Z0-9:_-]{1,90}$/),
});
const step = z.object({
  text: z.string().trim().min(1).max(260),
  photoId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
});
const instruction = z.object({
  title: z.string().trim().min(1).max(64),
  steps: z.array(step).min(1).max(24),
});
const facilityName = z.string().trim().min(1).max(80);
const mediaId = z.string().regex(/^[a-f0-9]{24}$/);
export const audiobooks = z.array(z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(64),
  cover: mediaId,
  chapters: z.array(mediaId).min(1).max(24).refine(ids => new Set(ids).size === ids.length),
}).strict()).max(16).refine(books => new Set(books.map(book => book.id)).size === books.length);

const shared = z.object({
  tv: tvSettings.optional(),
  books: audiobooks.optional(),
  stop: stopSchema.nullable(),
  channels: z
    .array(z.enum(stations))
    .min(1)
    .max(stations.length)
    .refine((ids) => new Set(ids).size === ids.length),
  guides: z.array(instruction).max(16),
  recipes: z
    .array(
      instruction.extend({
        ingredients: z.array(z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]+$/u)).max(24).optional(),
        steps: z
          .array(step.extend({
            minutes: z.number().int().min(1).max(180).optional(),
            audioId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
          }))
          .min(1)
          .max(24),
      }),
    )
    .max(16),
});
export const everydayUpdate = shared
  .extend({
    facility: z
      .object({ name: facilityName, url: z.string().trim().url().max(2048).startsWith('https://') })
      .nullable(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0);
export const everydayResponse = shared.extend({ facility: z.object({ name: facilityName }).nullable() });
export const storedSettings = shared
  .extend({
    facility: z
      .object({ name: facilityName, urlCiphertext: z.string(), urlIv: z.string(), urlAuthTag: z.string() })
      .nullable(),
  })
  .partial();
export type StoredSettings = z.infer<typeof storedSettings>;

export function settingsForCompanion(input: unknown) {
  const values = everydayResponse.partial().parse(input ?? {});
  return {
    stop: values.stop ?? null,
    channels: values.channels ?? [...defaultStations],
    recipes: values.recipes ?? [],
    guides: values.guides ?? [],
    ...(values.tv && { tv: values.tv }),
    ...(values.books && { books: values.books }),
    facility: values.facility ? { name: values.facility.name } : null,
  };
}

const programSchema = z.object({
  title: z.string().trim().min(1).max(500),
  beginNet: z.string().datetime({ offset: true }),
  duration: z.number().positive().max(86400),
  channel: z.object({ name: z.string() }),
});
export function parseProgram(input: unknown) {
  const { channels } = z
    .object({
      channels: z.array(z.object({ id: z.string(), timeSlots: z.array(z.array(z.unknown())) })),
    })
    .parse(input);
  const seen = new Set<string>();
  return channels
    .flatMap((channel) =>
      channel.timeSlots.flat().flatMap((item) => {
        const result = programSchema.safeParse(item);
        if (!result.success) return [];
        const { title, beginNet, duration, channel: service } = result.data;
        const start = Date.parse(beginNet);
        // A programme can appear in neighbouring time slots. Regional editions
        // share their parent channel and start time but have distinct names.
        const name = channel.id === 'info' ? 'ZDFinfo' : channel.id === 'neo' ? 'ZDFneo' : service.name;
        const key = name + ':' + start;
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ station: channel.id, name, title, start, end: start + duration * 1000 }];
      }),
    )
    .sort((a, b) => a.start - b.start);
}

const departure = z.object({
  departureTimePlanned: z.string().datetime({ offset: true }),
  departureTimeEstimated: z.string().datetime({ offset: true }).optional(),
  isCancelled: z.boolean().optional(),
  location: z.object({ properties: z.object({ platformName: z.string().optional() }).optional() }).optional(),
  transportation: z.object({
    name: z.string(),
    number: z.string().optional(),
    destination: z.object({ name: z.string() }),
    properties: z.object({ isCancelled: z.boolean().optional() }).optional(),
  }),
});
export function parseDepartures(input: unknown, now: number) {
  const { stopEvents } = z.object({ stopEvents: z.array(z.unknown()) }).parse(input);
  return stopEvents
    .flatMap((event) => {
      const parsed = departure.safeParse(event);
      if (!parsed.success) return [];
      const { departureTimePlanned, departureTimeEstimated, location, transportation, isCancelled } = parsed.data;
      const time = Date.parse(departureTimeEstimated || departureTimePlanned);
      if (time < now - 60_000) return [];
      return [
        {
          time,
          planned: Date.parse(departureTimePlanned),
          live: Boolean(departureTimeEstimated),
          line: transportation.number || transportation.name,
          direction: transportation.destination.name,
          platform: location?.properties?.platformName,
          cancelled: Boolean(isCancelled || transportation.properties?.isCancelled),
        },
      ];
    })
    .sort((a, b) => a.time - b.time)
    .slice(0, 12);
}

export const stopsResponse = z.object({ results: z.array(stopSchema) });
export const everydayParams = {
  params: z.object({ feature: z.enum(['tv-guide', 'kitchen', 'instructions', 'departures', 'meal-plan']) }),
};
export const featureResponse = z.union([
  z.object({ entries: shared.shape.recipes }),
  z.object({
    shows: z.array(
      z.object({
        station: z.string(),
        name: z.string(),
        title: z.string(),
        start: z.number(),
        end: z.number(),
      }),
    ),
  }),
  z.object({
    facility: facilityName.nullable(),
    meals: z.array(
      z.object({
        title: z.string(),
        date: z.string(),
        time: z.number().nullable(),
        location: z.string().optional(),
      }),
    ),
  }),
  z.object({
    stop: z.string().nullable(),
    departures: z.array(
      z.object({
        time: z.number(),
        planned: z.number(),
        live: z.boolean(),
        platform: z.string().optional(),
        line: z.string(),
        direction: z.string(),
        cancelled: z.boolean(),
      }),
    ),
  }),
]);
