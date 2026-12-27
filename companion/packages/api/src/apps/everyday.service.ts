import { readTelevision, searchBody, searchSeries } from './television.js';
import { ApiError, catchAsync } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import { z } from 'zod';
import Apps from './apps.model.js';
import {
  defaultStations,
  everydayUpdate,
  parseDepartures,
  parseProgram,
  storedSettings,
  stopSchema,
  type StoredSettings,
} from './everyday.js';
import { decryptPublicCalendarUrl, encryptPublicCalendarUrl } from './publicCalendar.crypto.js';
import { downloadPublicCalendar, parsePublicCalendar } from './publicCalendar.service.js';

const berlin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

async function load(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'error' });
  if (!response.ok) throw new Error('Schedule unavailable');
  return response.json();
}

// A single ARD response contains every channel. Share in-flight requests across devices.
const programs = new Map<string, { expires: number; data: Promise<ReturnType<typeof parseProgram>> }>();
function programForDay(day: string) {
  for (const [key, value] of programs) if (value.expires <= Date.now()) programs.delete(key);
  const cached = programs.get(day);
  if (cached) return cached.data;
  const data = load('https://programm-api.ard.de/program/api/program?day=' + day)
    .then(parseProgram)
    .catch((error) => {
      programs.delete(day);
      throw error;
    });
  programs.set(day, { data, expires: Date.now() + 900_000 });
  return data;
}

async function television(channels: StoredSettings['channels'] = [...defaultStations]) {
  const now = Date.now();
  const day = berlin.format(now);
  // Broadcast days start in the early morning. Include the previous schedule before 06:00.
  const days = new Set([day, berlin.format(now - 6 * 3600_000)]);
  const schedules = await Promise.all([...days].map(programForDay));
  const shows = new Map<string, ReturnType<typeof parseProgram>[number]>();
  for (const show of schedules.flat()) {
    if (!channels.some((id) => id === show.station) || show.end <= now) continue;
    if (show.start > now && berlin.format(show.start) !== day) continue;
    // Keep today's version when a programme appears in both schedules.
    const key = show.name + ':' + show.start;
    if (!shows.has(key)) shows.set(key, show);
  }
  return { shows: [...shows.values()].sort((a, b) => a.start - b.start) };
}

function efa(endpoint: 'STOPFINDER' | 'DM', params: Record<string, string>) {
  const query = new URLSearchParams({ outputFormat: 'rapidJSON', ...params });
  return load('https://efa.vrr.de/standard/XML_' + endpoint + '_REQUEST?' + query);
}

export const findSeries = catchAsync(async (req: Request, res: Response) => {
  const query = searchBody.parse(req.body);
  try {
    res.set('cache-control', 'private, no-store').send(await searchSeries(query));
  } catch {
    res.sendStatus(503);
  }
});

export const searchStops = catchAsync(async (req: Request, res: Response) => {
  try {
    const response = await efa('STOPFINDER', {
      type_sf: 'any',
      name_sf: String(req.query.q),
      locationServerActive: '1',
      anyObjFilter_sf: '2',
    });
    const results = z
      .array(z.unknown())
      .parse(response.locations ?? [])
      .flatMap((item) => {
        const stop = stopSchema.extend({ type: z.literal('stop') }).safeParse(item);
        return stop.success ? [{ id: stop.data.id, name: stop.data.name }] : [];
      });
    res.send({ results: results.slice(0, 12) });
  } catch {
    throw new ApiError(502, 'Die Haltestellensuche ist derzeit nicht erreichbar.');
  }
});

async function meals(url: string) {
  const entries = parsePublicCalendar(await downloadPublicCalendar(url), null, 'Europe/Berlin');
  const today = berlin.format(Date.now());
  return entries
    .flatMap(({ title, startAt, allDay, location }) => {
      const time = Date.parse(startAt);
      const date = allDay ? startAt.slice(0, 10) : berlin.format(time);
      return date >= today ? [{ title, date, time: allDay ? null : time, location }] : [];
    })
    .slice(0, 70);
}

export async function prepareEveryday(input: unknown, patient: string): Promise<StoredSettings | undefined> {
  if (!input) return undefined;
  const { facility, ...values } = everydayUpdate.parse(input);
  if (values.books?.length) {
    const album = await Apps.findOne({ patient }).select('photos._id photos.contentType');
    const types = new Map(album?.photos.map(photo => [String(photo._id), photo.contentType]));
    if (values.books.some(book => !types.get(book.cover)?.startsWith('image/') ||
        book.chapters.some(id => !types.get(id)?.startsWith('audio/')))) {
      throw new ApiError(400, 'Bitte Titelbild und Kapitel aus dem eigenen Album auswählen.');
    }
  }
  if (!facility) return facility === null ? { ...values, facility: null } : values;
  try {
    await meals(facility.url);
    return { ...values, facility: { name: facility.name, ...encryptPublicCalendarUrl(facility.url, patient) } };
  } catch {
    throw new ApiError(
      400,
      'Speiseplan konnte nicht verbunden werden. Bitte Kalenderadresse und Serverkonfiguration prüfen.',
    );
  }
}

async function readFeature(feature: string, settings: StoredSettings, patient: string) {
  switch (feature) {
    case 'tv-guide':
      if (!settings.tv) return television(settings.channels);
      {
        const [guide, tv] = await Promise.all([
          television(settings.channels).catch(() => ({ shows: [] })),
          readTelevision(settings.tv),
        ]);
        return { ...guide, tv };
      }
    case 'kitchen':
      return { entries: settings.recipes ?? [] };
    case 'instructions':
      return { entries: settings.guides ?? [] };
    case 'departures': {
      if (!settings.stop) return { stop: null, departures: [] };
      const data = await efa('DM', {
        name_dm: settings.stop.id,
        type_dm: 'stop',
        mode: 'direct',
        useRealtime: '1',
        limit: '12',
      });
      return { stop: settings.stop.name, departures: parseDepartures(data, Date.now()) };
    }
    case 'meal-plan': {
      if (!settings.facility) return { facility: null, meals: [] };
      const url = decryptPublicCalendarUrl(settings.facility, patient);
      return { facility: settings.facility.name, meals: await meals(url) };
    }
    default:
      throw new ApiError(404, 'Unbekannte App.');
  }
}

export const deviceEveryday = catchAsync(async (req: Request, res: Response) => {
  const { patient, organization } = res.locals.device;
  if (!patient) throw new ApiError(403, 'Keine Person zugeordnet.');
  const selection =
    req.params.feature === 'meal-plan'
      ? 'everyday.facility.name +everyday.facility.urlCiphertext +everyday.facility.urlIv +everyday.facility.urlAuthTag'
      : 'everyday.tv everyday.channels everyday.stop everyday.guides everyday.recipes';
  const entry = await Apps.findOne({ patient, organization }).select(selection).lean();
  const settings = storedSettings.parse(entry?.everyday ?? {});
  res.setHeader('cache-control', 'no-store');
  try {
    res.send(await readFeature(String(req.params.feature), settings, String(patient)));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, 'Die Daten konnten nicht abgerufen werden.');
  }
});
