import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { formatInTimeZone, zonedTimeToUtc } from 'date-fns-tz';
import rrulePackage from 'rrule';
import httpStatus from 'http-status';
import { ApiError } from '@internetderdinge/api';
import Apps from './apps.model.js';
import type { CalendarEntrySettings } from './apps.service.js';
import { configuredCalendarEntries, mergedCalendarEntries } from './apps.service.js';
import {
  MAX_CALENDAR_ENTRIES,
  MAX_PUBLIC_CALENDAR_FILTER_KEY_LENGTH,
  MAX_PUBLIC_CALENDAR_URL_LENGTH,
  PUBLIC_CALENDAR_FILTER_KEY_PATTERN,
} from './calendarSettings.js';
import {
  decryptPublicCalendarUrl,
  encryptPublicCalendarUrl,
  type EncryptedPublicCalendarUrl,
} from './publicCalendar.crypto.js';

const { rrulestr } = rrulePackage;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_ICS_EVENTS = 2500;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 5000;
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const RECURRENCE_PAST_MS = 24 * 60 * 60 * 1000;
const RECURRENCE_FUTURE_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_RECURRENCES_PER_SERIES = 100;

export type PublicFeedErrorCode = 'FETCH_FAILED' | 'INVALID_FEED';
export type PublicFeedStatus = {
  configured: boolean;
  revision: string | null;
  host: string | null;
  filterKey: string | null;
  status: 'disabled' | 'ok' | 'stale' | 'error';
  eventCount: number;
  lastSyncedAt: string | null;
  errorCode?: PublicFeedErrorCode;
};

type IcsProperty = { value: string; params: Record<string, string> };
type ParsedDate = { date: Date; allDay: boolean };

class PublicFeedError extends Error {
  constructor(readonly code: PublicFeedErrorCode) {
    super(code);
  }
}

const text = (value: unknown, maximum: number): string | null => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized ? normalized.slice(0, maximum) : null;
};

const normalizedFilterKey = (value: unknown): string | null => {
  const normalized = text(value, MAX_PUBLIC_CALENDAR_FILTER_KEY_LENGTH);
  return normalized && PUBLIC_CALENDAR_FILTER_KEY_PATTERN.test(normalized) ? normalized : null;
};

const isForbiddenIpv4 = (address: string): boolean => {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return true;
  const [a, b, c] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
};

export const isPublicAddress = (address: string): boolean => {
  const version = isIP(address);
  if (version === 4) return !isForbiddenIpv4(address);
  return false;
};

export const validatePublicFeedUrl = (input: string): URL => {
  if (input.length > MAX_PUBLIC_CALENDAR_URL_LENGTH) throw new PublicFeedError('FETCH_FAILED');
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new PublicFeedError('FETCH_FAILED');
  }
  if (
    url.protocol !== 'https:' ||
    (url.port && url.port !== '443') ||
    url.username ||
    url.password ||
    !url.hostname ||
    url.hostname.startsWith('[') ||
    url.hostname.endsWith(']') ||
    isIP(url.hostname)
  ) {
    throw new PublicFeedError('FETCH_FAILED');
  }
  return url;
};

const resolvedPublicAddresses = async (hostname: string, deadline: number) => {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new PublicFeedError('FETCH_FAILED');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    lookup(hostname, { family: 4, all: true, verbatim: true }),
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new PublicFeedError('FETCH_FAILED')), remaining);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new PublicFeedError('FETCH_FAILED');
  }
  return addresses;
};

const download = async (target: URL, redirects = 0, deadline = Date.now() + FETCH_TIMEOUT_MS): Promise<string> => {
  const url = validatePublicFeedUrl(target.toString());
  const addresses = await resolvedPublicAddresses(url.hostname, deadline).catch(() => {
    throw new PublicFeedError('FETCH_FAILED');
  });

  return new Promise<string>((resolve, reject) => {
    const clearDeadline = () => {
      clearTimeout(deadlineTimer);
    };
    const fail = () => {
      clearDeadline();
      reject(new PublicFeedError('FETCH_FAILED'));
    };
    const feedRequest = request(
      {
        protocol: 'https:',
        hostname: url.hostname,
        port: 443,
        family: 4,
        autoSelectFamily: false,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: {
          accept: 'text/calendar,text/plain;q=0.9,*/*;q=0.1',
          'user-agent': 'AvatarMediKi-PublicCalendar/1.0',
        },
        servername: url.hostname,
        lookup: ((
          _hostname: string,
          _options: unknown,
          callback: (error: Error | null, address: string, family: number) => void
        ) => {
          const selected = addresses[0];
          callback(null, selected.address, selected.family);
        }) as any,
      } as any,
      (response) => {
        const status = response.statusCode || 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          if (redirects >= MAX_REDIRECTS) return fail();
          let redirect: URL;
          try {
            redirect = new URL(response.headers.location, url);
          } catch {
            return fail();
          }
          clearDeadline();
          void download(redirect, redirects + 1, deadline).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          response.resume();
          fail();
          return;
        }
        const contentType = String(response.headers['content-type'] || '').toLowerCase();
        if (!/^text\/(calendar|plain)(?:;|$)/.test(contentType)) {
          response.resume();
          fail();
          return;
        }
        const announcedLength = Number(response.headers['content-length'] || 0);
        if (announcedLength > MAX_RESPONSE_BYTES) {
          response.destroy();
          fail();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', (chunk: Buffer | string) => {
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += buffer.length;
          if (size > MAX_RESPONSE_BYTES) {
            response.destroy();
            fail();
            return;
          }
          chunks.push(buffer);
        });
        response.on('end', () => {
          clearDeadline();
          resolve(Buffer.concat(chunks).toString('utf8'));
        });
        response.on('error', fail);
      }
    );
    feedRequest.setTimeout(Math.max(1, deadline - Date.now()), () => feedRequest.destroy(new Error('timeout')));
    const deadlineTimer = setTimeout(
      () => feedRequest.destroy(new Error('deadline exceeded')),
      Math.max(1, deadline - Date.now())
    );
    feedRequest.on('error', fail);
    feedRequest.end();
  });
};

export const downloadPublicCalendar = (url: string): Promise<string> => download(validatePublicFeedUrl(url));

const unfoldLines = (source: string): string[] =>
  source
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');

const unescapeIcsText = (value: string): string =>
  value
    .replace(/\\[nN]/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();

const parseProperty = (line: string): { name: string; property: IcsProperty } | null => {
  const separator = line.indexOf(':');
  if (separator <= 0) return null;
  const descriptor = line.slice(0, separator).split(';');
  const name = descriptor.shift()?.toUpperCase();
  if (!name) return null;
  const params: Record<string, string> = {};
  descriptor.forEach((part) => {
    const equals = part.indexOf('=');
    if (equals > 0) params[part.slice(0, equals).toUpperCase()] = part.slice(equals + 1).replace(/^"|"$/g, '');
  });
  return { name, property: { value: line.slice(separator + 1), params } };
};

const parseIcsDate = ({ value, params }: IcsProperty, defaultTimezone?: string | null): ParsedDate | null => {
  const compact = value.trim();
  const allDay = params.VALUE?.toUpperCase() === 'DATE' || /^\d{8}$/.test(compact);
  const match = compact.match(/^(\d{4})(\d{2})(\d{2})$/) ??
    compact.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d\d)?(Z)?$/);
  if (!match) return null;
  const [, year, month, day, hour = '00', minute = '00', second = '00', utc] = match;
  const numeric = [year, month, day, hour, minute, second].map(Number);
  const [numericYear, numericMonth, numericDay, numericHour, numericMinute, numericSecond] = numeric;
  const daysInMonth = new Date(Date.UTC(numericYear, numericMonth, 0)).getUTCDate();
  if (
    numericMonth < 1 ||
    numericMonth > 12 ||
    numericDay < 1 ||
    numericDay > daysInMonth ||
    numericHour > 23 ||
    numericMinute > 59 ||
    numericSecond > 59
  ) {
    return null;
  }
  const dateParts = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  let date: Date;
  if (allDay || utc) date = new Date(`${dateParts}Z`);
  else if (params.TZID || defaultTimezone) {
    try {
      date = zonedTimeToUtc(dateParts, params.TZID || defaultTimezone!);
      if (formatInTimeZone(date, params.TZID || defaultTimezone!, "yyyy-MM-dd'T'HH:mm:ss") !== dateParts) return null;
    } catch {
      return null;
    }
  } else return null;
  return Number.isNaN(date.getTime()) ? null : { date, allDay };
};

const floatingWallDate = (property: IcsProperty): Date | null => {
  const match = property.value.trim().match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d\d)?$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '00'] = match;
  return new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
};

const wallDateToUtc = (date: Date, timezone: string): Date =>
  zonedTimeToUtc(
    `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(
      2,
      '0'
    )}T${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}:${String(
      date.getUTCSeconds()
    ).padStart(2, '0')}`,
    timezone
  );

const stableUuid = (identity: string): string => {
  const bytes = Buffer.from(createHash('sha256').update(identity).digest().subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

const tokenValues = (properties: Map<string, IcsProperty[]>, name: string): string[] =>
  (properties.get(name) || []).flatMap(({ value }) => {
    const tokens: string[] = [];
    let current = '';
    let escaped = false;
    for (const character of value) {
      if (character === ',' && !escaped) {
        tokens.push(current);
        current = '';
      } else {
        current += character;
      }
      escaped = character === '\\' && !escaped;
      if (character !== '\\') escaped = false;
    }
    tokens.push(current);
    return tokens.map(unescapeIcsText).filter(Boolean);
  });

const matchesFilter = (properties: Map<string, IcsProperty[]>, filterKey: string | null): boolean => {
  if (!filterKey) return true;
  const sought = filterKey.toLocaleLowerCase('en-US');
  return [...tokenValues(properties, 'CATEGORIES'), ...tokenValues(properties, 'X-AVATARMEDIKI-KEY')].some(
    (token) => token.toLocaleLowerCase('en-US') === sought
  );
};

const first = (properties: Map<string, IcsProperty[]>, name: string): IcsProperty | undefined => properties.get(name)?.[0];

const safeRecurrenceRule = (value: string): boolean => {
  if (!value || value.length > 500) return false;
  const rawParts = value.split(';').map((part) => {
    const separator = part.indexOf('=');
    return [part.slice(0, separator).toUpperCase(), part.slice(separator + 1).toUpperCase()] as const;
  });
  const parts = new Map(rawParts);
  if (parts.size !== rawParts.length) return false;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(parts.get('FREQ') || '')) return false;
  // This rrule version can spend unbounded CPU on some formally valid but
  // impossible BY* combinations. Keep the server-side MVP intentionally
  // smaller until recurrence expansion can run in an isolated worker.
  const allowed = new Set(['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'WKST']);
  if ([...parts.keys()].some((key) => !allowed.has(key))) return false;
  const interval = Number(parts.get('INTERVAL') || 1);
  const count = Number(parts.get('COUNT') || 1);
  if (!Number.isInteger(interval) || interval < 1 || interval > 366) return false;
  if (!Number.isInteger(count) || count < 1 || count > 10_000) return false;
  const byDay = parts.get('BYDAY');
  if (byDay !== undefined) {
    const weekdays = byDay.split(',');
    if (
      parts.get('FREQ') !== 'WEEKLY' ||
      weekdays.length > 7 ||
      new Set(weekdays).size !== weekdays.length ||
      weekdays.some((weekday) => !/^(MO|TU|WE|TH|FR|SA|SU)$/.test(weekday))
    ) {
      return false;
    }
  }
  const weekStart = parts.get('WKST');
  if (weekStart !== undefined && !/^(MO|TU|WE|TH|FR|SA|SU)$/.test(weekStart)) return false;
  const until = parts.get('UNTIL');
  if (until !== undefined && !parseIcsDate({ value: until, params: {} }, 'UTC')) return false;
  return true;
};

const occurrencesFor = (
  properties: Map<string, IcsProperty[]>,
  start: ParsedDate,
  end: ParsedDate | null,
  defaultTimezone?: string | null
): Date[] => {
  const rrule = first(properties, 'RRULE')?.value;
  if (rrule && !safeRecurrenceRule(rrule)) return [];
  try {
    const startProperty = first(properties, 'DTSTART')!;
    const timezone = startProperty.params.TZID || defaultTimezone || null;
    const wallStart = timezone && !start.allDay ? floatingWallDate(startProperty) : null;
    let dates = [start.date];
    if (rrule) {
      const rule = rrulestr(`RRULE:${rrule}`, { dtstart: wallStart || start.date });
      const now = Date.now();
      let count = 0;
      dates = rule.between(new Date(now - RECURRENCE_PAST_MS), new Date(now + RECURRENCE_FUTURE_MS), true, () => {
        count += 1;
        return count <= MAX_RECURRENCES_PER_SERIES;
      });
      dates = dates.map((date) => (wallStart && timezone ? wallDateToUtc(date, timezone) : date));
    }
    const rdates = (properties.get('RDATE') || [])
      .flatMap((property) => property.value.split(',').map((value) => parseIcsDate({ ...property, value }, timezone)?.date))
      .filter((value): value is Date => Boolean(value));
    const excluded = new Set(
      (properties.get('EXDATE') || [])
        .flatMap((property) =>
          property.value.split(',').map((value) => parseIcsDate({ ...property, value }, timezone)?.date.toISOString())
        )
        .filter((value): value is string => Boolean(value))
    );
    return [...new Map([...dates, ...rdates].map((date) => [date.toISOString(), date])).values()]
      .filter((date) => !excluded.has(date.toISOString()))
      .sort((left, right) => left.getTime() - right.getTime())
      .slice(0, MAX_RECURRENCES_PER_SERIES);
  } catch {
    return [start.date];
  }
};

export const parsePublicCalendar = (
  source: string,
  filterKey?: string | null,
  defaultTimezone?: string | null,
  feedSourceId = stableUuid('public-calendar-legacy-source')
): CalendarEntrySettings[] => {
  if (!/BEGIN:VCALENDAR/i.test(source) || !/END:VCALENDAR/i.test(source)) {
    throw new PublicFeedError('INVALID_FEED');
  }
  const events: Map<string, IcsProperty[]>[] = [];
  let current: Map<string, IcsProperty[]> | null = null;
  for (const line of unfoldLines(source)) {
    if (line.toUpperCase() === 'BEGIN:VEVENT') {
      if (events.length >= MAX_ICS_EVENTS) break;
      current = new Map();
      continue;
    }
    if (line.toUpperCase() === 'END:VEVENT') {
      if (current) events.push(current);
      current = null;
      continue;
    }
    if (!current) continue;
    const parsed = parseProperty(line);
    if (!parsed) continue;
    current.set(parsed.name, [...(current.get(parsed.name) || []), parsed.property]);
  }

  const entries: CalendarEntrySettings[] = [];
  const rankCandidates = () => {
    const currentThreshold = Date.now() - RECURRENCE_PAST_MS;
    entries.sort((left, right) => {
      const leftOld = new Date(left.startAt).getTime() < currentThreshold ? 1 : 0;
      const rightOld = new Date(right.startAt).getTime() < currentThreshold ? 1 : 0;
      return leftOld - rightOld || left.startAt.localeCompare(right.startAt);
    });
  };
  for (const properties of events) {
    if (first(properties, 'STATUS')?.value.trim().toUpperCase() === 'CANCELLED') continue;
    if (!matchesFilter(properties, normalizedFilterKey(filterKey))) continue;
    const start = first(properties, 'DTSTART');
    const summary = text(unescapeIcsText(first(properties, 'SUMMARY')?.value || ''), 160);
    if (!start || !summary) continue;
    const parsedStart = parseIcsDate(start, defaultTimezone);
    if (!parsedStart) continue;
    const parsedEnd = first(properties, 'DTEND') ? parseIcsDate(first(properties, 'DTEND')!, defaultTimezone) : null;
    const duration =
      parsedEnd && parsedEnd.date >= parsedStart.date ? parsedEnd.date.getTime() - parsedStart.date.getTime() : null;
    const uid =
      text(unescapeIcsText(first(properties, 'UID')?.value || ''), 500) || `${summary}:${parsedStart.date.toISOString()}`;
    const location = text(unescapeIcsText(first(properties, 'LOCATION')?.value || ''), 240);
    for (const occurrence of occurrencesFor(properties, parsedStart, parsedEnd, defaultTimezone)) {
      entries.push({
        id: stableUuid(`public-calendar:${feedSourceId}:${uid}:${occurrence.toISOString()}`),
        title: summary,
        startAt: occurrence.toISOString(),
        ...(duration !== null ? { endAt: new Date(occurrence.getTime() + duration).toISOString() } : {}),
        ...(location ? { location } : {}),
        reminderMinutesBefore: null,
        ...(parsedStart.allDay ? { allDay: true } : {}),
      });
    }
    if (entries.length > MAX_ICS_EVENTS) {
      rankCandidates();
      entries.splice(MAX_ICS_EVENTS);
    }
  }
  rankCandidates();
  return configuredCalendarEntries(entries).slice(0, MAX_CALENDAR_ENTRIES);
};

const statusFor = (entry: any): PublicFeedStatus => {
  const feed = entry?.calendar?.publicFeed;
  const configured = Boolean(feed?.revision && feed?.host && feed?.connectedAt);
  if (!configured) {
    return {
      configured: false,
      revision: entry?.calendar?.publicFeedTombstoneRevision ? String(entry.calendar.publicFeedTombstoneRevision) : null,
      host: null,
      filterKey: null,
      status: 'disabled',
      eventCount: 0,
      lastSyncedAt: null,
    };
  }
  const entries = configuredCalendarEntries(feed.entries);
  const errorCode = feed.errorCode as PublicFeedErrorCode | undefined;
  const lastSyncedAt = feed.lastSyncedAt ? new Date(feed.lastSyncedAt) : null;
  const tooOld = !lastSyncedAt || Date.now() - lastSyncedAt.getTime() >= REFRESH_INTERVAL_MS;
  return {
    configured: true,
    revision: String(feed.revision),
    host: String(feed.host),
    filterKey: normalizedFilterKey(feed.filterKey),
    status: errorCode ? (entries.length ? 'stale' : 'error') : tooOld ? 'stale' : 'ok',
    eventCount: entries.length,
    lastSyncedAt: lastSyncedAt?.toISOString() || null,
    ...(errorCode ? { errorCode } : {}),
  };
};

const secretSelection = '+calendar.publicFeed.urlCiphertext +calendar.publicFeed.urlIv +calendar.publicFeed.urlAuthTag';

export const getPublicFeedStatus = async (patient: string): Promise<PublicFeedStatus> =>
  statusFor(await Apps.findOne({ patient }));

const getConnection = async (patient: string): Promise<any> => Apps.findOne({ patient }).select(secretSelection);

const encryptedFrom = (feed: any): EncryptedPublicCalendarUrl | null =>
  feed?.urlCiphertext && feed?.urlIv && feed?.urlAuthTag
    ? { urlCiphertext: feed.urlCiphertext, urlIv: feed.urlIv, urlAuthTag: feed.urlAuthTag }
    : null;

const refreshes = new Map<string, Promise<PublicFeedStatus>>();

export const refreshPublicFeed = async (patient: string): Promise<PublicFeedStatus> => {
  const canonicalPatient = patient.toLowerCase();
  const initialEntry = await getConnection(canonicalPatient);
  const revision = initialEntry?.calendar?.publicFeed?.revision;
  if (!revision) return statusFor(initialEntry);
  const refreshKey = `${canonicalPatient}:${revision}`;
  const active = refreshes.get(refreshKey);
  if (active) return active;
  const operation = (async () => {
    const entry = initialEntry;
    const feed = entry?.calendar?.publicFeed;
    const encrypted = encryptedFrom(feed);
    if (!encrypted) return statusFor(entry);
    const leaseNow = new Date();
    const lease = await Apps.findOneAndUpdate(
      {
        patient: canonicalPatient,
        'calendar.publicFeed.revision': revision,
        'calendar.publicFeed.host': { $exists: true },
        $or: [
          { 'calendar.publicFeed.refreshLeaseUntil': { $exists: false } },
          { 'calendar.publicFeed.refreshLeaseUntil': { $lte: leaseNow } },
        ],
      },
      {
        $set: {
          'calendar.publicFeed.lastAttemptAt': leaseNow,
          'calendar.publicFeed.refreshLeaseUntil': new Date(leaseNow.getTime() + FETCH_TIMEOUT_MS + 2000),
        },
      },
      { new: true }
    );
    if (!lease) return statusFor(entry);
    let url: string;
    try {
      url = decryptPublicCalendarUrl(encrypted, canonicalPatient);
    } catch {
      await Apps.updateOne(
        {
          patient: canonicalPatient,
          'calendar.publicFeed.revision': revision,
          'calendar.publicFeed.host': { $exists: true },
        },
        {
          $set: { 'calendar.publicFeed.lastAttemptAt': new Date(), 'calendar.publicFeed.errorCode': 'FETCH_FAILED' },
          $unset: { 'calendar.publicFeed.refreshLeaseUntil': 1 },
        }
      );
      return statusFor(await Apps.findOne({ patient: canonicalPatient }));
    }
    try {
      const source = await download(validatePublicFeedUrl(url));
      const entries = parsePublicCalendar(
        source,
        normalizedFilterKey(feed.filterKey),
        text(feed.timezone, 64),
        String(feed.sourceId)
      );
      const now = new Date();
      const updated = await Apps.findOneAndUpdate(
        {
          patient: canonicalPatient,
          'calendar.publicFeed.revision': revision,
          'calendar.publicFeed.host': { $exists: true },
        },
        {
          $set: {
            'calendar.publicFeed.entries': entries,
            'calendar.publicFeed.lastSyncedAt': now,
            'calendar.publicFeed.lastAttemptAt': now,
          },
          $unset: { 'calendar.publicFeed.errorCode': 1, 'calendar.publicFeed.refreshLeaseUntil': 1 },
        },
        { new: true, runValidators: true }
      );
      return statusFor(updated || (await Apps.findOne({ patient: canonicalPatient })));
    } catch (error) {
      const errorCode: PublicFeedErrorCode = error instanceof PublicFeedError ? error.code : 'FETCH_FAILED';
      const updated = await Apps.findOneAndUpdate(
        {
          patient: canonicalPatient,
          'calendar.publicFeed.revision': revision,
          'calendar.publicFeed.host': { $exists: true },
        },
        {
          $set: { 'calendar.publicFeed.lastAttemptAt': new Date(), 'calendar.publicFeed.errorCode': errorCode },
          $unset: { 'calendar.publicFeed.refreshLeaseUntil': 1 },
        },
        { new: true }
      );
      return statusFor(updated || (await Apps.findOne({ patient: canonicalPatient })));
    }
  })().finally(() => refreshes.delete(refreshKey));
  refreshes.set(refreshKey, operation);
  return operation;
};

export const connectPublicFeed = async ({
  patient,
  organization,
  url,
  filterKey,
  timezone,
  expectedRevision,
}: {
  patient: string;
  organization: string;
  url?: string;
  filterKey?: string | null;
  timezone?: string | null;
  expectedRevision?: string | null;
}): Promise<PublicFeedStatus> => {
  const canonicalPatient = patient.toLowerCase();
  const existing = await getConnection(canonicalPatient);
  const existingEncrypted = encryptedFrom(existing?.calendar?.publicFeed);
  const activeRevision = existing?.calendar?.publicFeed?.revision ? String(existing.calendar.publicFeed.revision) : null;
  const tombstoneRevision = existing?.calendar?.publicFeedTombstoneRevision
    ? String(existing.calendar.publicFeedTombstoneRevision)
    : null;
  const currentRevision = activeRevision || tombstoneRevision;
  if ((currentRevision && expectedRevision !== currentRevision) || (!currentRevision && expectedRevision)) {
    throw new ApiError(httpStatus.CONFLICT, 'Public calendar configuration changed concurrently');
  }
  let targetUrl: string;
  if (url) targetUrl = validatePublicFeedUrl(url.trim()).toString();
  else if (existingEncrypted) targetUrl = decryptPublicCalendarUrl(existingEncrypted, canonicalPatient);
  else throw new ApiError(httpStatus.BAD_REQUEST, 'A public calendar URL is required for the first connection');

  const normalizedFilter =
    filterKey === undefined
      ? normalizedFilterKey(existing?.calendar?.publicFeed?.filterKey)
      : normalizedFilterKey(filterKey);
  const sourceId = url ? randomUUID() : String(existing?.calendar?.publicFeed?.sourceId || randomUUID());
  const encrypted = encryptPublicCalendarUrl(targetUrl, canonicalPatient);
  const revision = randomUUID();
  const now = new Date();
  let claimed: any;
  try {
    claimed = await Apps.findOneAndUpdate(
      {
        patient: canonicalPatient,
        ...(activeRevision
          ? { 'calendar.publicFeed.revision': activeRevision }
          : tombstoneRevision
          ? { 'calendar.publicFeedTombstoneRevision': tombstoneRevision }
          : {
              'calendar.publicFeed.revision': { $exists: false },
              'calendar.publicFeedTombstoneRevision': { $exists: false },
            }),
      },
      {
        $set: {
          organization,
          'calendar.publicFeed.revision': revision,
          'calendar.publicFeed.sourceId': sourceId,
          'calendar.publicFeed.host': new URL(targetUrl).hostname,
          'calendar.publicFeed.filterKey': normalizedFilter,
          'calendar.publicFeed.timezone': timezone || null,
          'calendar.publicFeed.urlCiphertext': encrypted.urlCiphertext,
          'calendar.publicFeed.urlIv': encrypted.urlIv,
          'calendar.publicFeed.urlAuthTag': encrypted.urlAuthTag,
          'calendar.publicFeed.entries': [],
          'calendar.publicFeed.connectedAt': existing?.calendar?.publicFeed?.connectedAt || now,
          'calendar.publicFeed.lastAttemptAt': now,
        },
        $unset: {
          'calendar.publicFeedTombstoneRevision': 1,
          'calendar.publicFeed.lastSyncedAt': 1,
          'calendar.publicFeed.errorCode': 1,
          'calendar.publicFeed.refreshLeaseUntil': 1,
        },
      },
      {
        new: true,
        upsert: !existing,
        setDefaultsOnInsert: !existing,
        runValidators: true,
      }
    );
  } catch (error: any) {
    if (error?.code === 11000) {
      throw new ApiError(httpStatus.CONFLICT, 'Public calendar configuration changed concurrently');
    }
    throw error;
  }
  if (!claimed) throw new ApiError(httpStatus.CONFLICT, 'Public calendar configuration changed concurrently');

  let entries: CalendarEntrySettings[];
  try {
    entries = parsePublicCalendar(await download(validatePublicFeedUrl(targetUrl)), normalizedFilter, timezone, sourceId);
  } catch (error) {
    const errorCode: PublicFeedErrorCode = error instanceof PublicFeedError ? error.code : 'FETCH_FAILED';
    await Apps.findOneAndUpdate(
      { patient: canonicalPatient, 'calendar.publicFeed.revision': revision },
      { $set: { 'calendar.publicFeed.lastAttemptAt': new Date(), 'calendar.publicFeed.errorCode': errorCode } },
      { new: true }
    );
    throw new ApiError(httpStatus.BAD_GATEWAY, 'Public calendar could not be fetched or parsed');
  }

  const syncedAt = new Date();
  const updated = await Apps.findOneAndUpdate(
    {
      patient: canonicalPatient,
      'calendar.publicFeed.revision': revision,
      'calendar.publicFeed.host': { $exists: true },
    },
    {
      $set: {
        'calendar.publicFeed.entries': entries,
        'calendar.publicFeed.lastSyncedAt': syncedAt,
        'calendar.publicFeed.lastAttemptAt': syncedAt,
      },
      $unset: { 'calendar.publicFeed.errorCode': 1 },
    },
    { new: true, runValidators: true }
  );
  return statusFor(updated || (await Apps.findOne({ patient: canonicalPatient })));
};

export const disconnectPublicFeed = async (patient: string, expectedRevision: string): Promise<void> => {
  const result = await Apps.updateOne(
    { patient: patient.toLowerCase(), 'calendar.publicFeed.revision': expectedRevision },
    {
      $unset: { 'calendar.publicFeed': 1 },
      $set: { 'calendar.publicFeedTombstoneRevision': randomUUID() },
    }
  );
  if (!result.matchedCount) {
    throw new ApiError(httpStatus.CONFLICT, 'Public calendar configuration changed concurrently');
  }
};

export const refreshPublicFeedIfStale = async (entry: any): Promise<void> => {
  const feed = entry?.calendar?.publicFeed;
  if (!feed?.host) return;
  const lastAttempt = feed.lastAttemptAt ? new Date(feed.lastAttemptAt).getTime() : 0;
  if (Date.now() - lastAttempt >= REFRESH_INTERVAL_MS) await refreshPublicFeed(String(entry.patient));
};

export { mergedCalendarEntries };
