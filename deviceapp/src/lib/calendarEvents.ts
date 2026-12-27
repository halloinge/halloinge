import { deviceDateKey } from "./deviceDate";
import type { DeviceCalendarEntry } from "./devicePairing";
import { findCallContact, type CallContact } from "@/components/VideoCall/contacts";

export const MAX_DEVICE_CALENDAR_ENTRIES = 200;
export const CALENDAR_REMINDER_GRACE_MS = 2 * 60 * 60 * 1000;

const MAX_ACKNOWLEDGEMENTS = 1_000;
const MAX_REMINDER_MINUTES_BEFORE = 7 * 24 * 60;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_UTC_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?Z$/;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const REMINDER_KEY_PATTERN =
  /^calendar-reminder:v1:[0-9a-f-]{36}:[^:]{1,100}:(?:none|\d{1,5})$/i;

const FALLBACK_EVENT_COLORS = [
  "#57A5FF",
  "#54C98B",
  "#F29D49",
  "#B08CFF",
] as const;

export type CalendarReminderAcknowledgements = Record<string, string>;

export type DueCalendarReminder = {
  key: string;
  entry: DeviceCalendarEntry;
  reminderAt: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizedIsoUtc(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = ISO_UTC_PATTERN.exec(trimmed);
  if (!match) return null;

  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  const [, year, month, day, hour, minute, second] = match;
  if (
    date.getUTCFullYear() !== Number(year) ||
    date.getUTCMonth() + 1 !== Number(month) ||
    date.getUTCDate() !== Number(day) ||
    date.getUTCHours() !== Number(hour) ||
    date.getUTCMinutes() !== Number(minute) ||
    date.getUTCSeconds() !== Number(second)
  ) {
    return null;
  }

  return date.toISOString();
}

function requiredText(value: unknown, maximumLength: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maximumLength ? normalized : null;
}

function optionalText(
  value: unknown,
  maximumLength: number
): string | null | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized) return undefined;
  return normalized.length <= maximumLength ? normalized : null;
}

export function normalizeDeviceCalendarEntry(
  value: unknown
): DeviceCalendarEntry | null {
  if (!isRecord(value)) return null;

  const id = requiredText(value.id, 36);
  const title = requiredText(value.title, 160);
  const startAt = normalizedIsoUtc(value.startAt);
  if (!id || !UUID_PATTERN.test(id) || !title || !startAt) return null;

  const location = optionalText(value.location, 240);
  const notes = optionalText(value.notes, 1_000);
  if (location === null || notes === null) return null;
  if (value.allDay !== undefined && typeof value.allDay !== "boolean") {
    return null;
  }

  let endAt: string | undefined;
  if (value.endAt !== undefined && value.endAt !== null && value.endAt !== "") {
    const normalizedEnd = normalizedIsoUtc(value.endAt);
    if (!normalizedEnd || Date.parse(normalizedEnd) < Date.parse(startAt)) {
      return null;
    }
    endAt = normalizedEnd;
  }

  let color: string | undefined;
  if (value.color !== undefined && value.color !== null && value.color !== "") {
    if (
      typeof value.color !== "string" ||
      !COLOR_PATTERN.test(value.color.trim())
    ) {
      return null;
    }
    color = value.color.trim().toUpperCase();
  }

  const visitContactId = typeof value.visitContactId === "string" &&
    (/^[a-f\d]{24}$/i.test(value.visitContactId) || UUID_PATTERN.test(value.visitContactId))
    ? value.visitContactId : undefined;
  const reminderMinutesBefore = value.reminderMinutesBefore;
  if (
    reminderMinutesBefore !== null &&
    (!Number.isInteger(reminderMinutesBefore) ||
      Number(reminderMinutesBefore) < 0 ||
      Number(reminderMinutesBefore) > MAX_REMINDER_MINUTES_BEFORE)
  ) {
    return null;
  }

  return {
    id: id.toLowerCase(),
    title,
    startAt,
    ...(value.groupMeeting === true ? { groupMeeting: true } : {}),
    ...(value.meetingCancelled === true && Array.isArray(value.meetingGuests) && value.meetingGuests.length ? { meetingCancelled: true } : {}),
    ...(Array.isArray(value.meetingGuests) && value.meetingGuests.length > 0 && value.meetingGuests.length <= 7 &&
      value.meetingGuests.every(id => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id))
      ? { meetingGuests: [...new Set<string>(value.meetingGuests)] } : {}),
    ...(visitContactId ? { visitContactId } : {}),
    ...(visitContactId && value.visitRescheduled === true ? { visitRescheduled: true } : {}),
    ...(endAt ? { endAt } : {}),
    ...(value.allDay === true ? { allDay: true } : {}),
    ...(location ? { location } : {}),
    ...(notes ? { notes } : {}),
    ...(color ? { color } : {}),
    reminderMinutesBefore:
      reminderMinutesBefore === null ? null : Number(reminderMinutesBefore),
  };
}

export function calendarVisit(
  entry: DeviceCalendarEntry,
  contacts: readonly CallContact[],
  timeZone: string,
) {
  if (!entry.visitContactId) return null;
  const visitor = findCallContact(entry.visitContactId, contacts);
  const hour = Number(new Intl.DateTimeFormat("de-DE", {
    timeZone, hour: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(entry.startAt)).find(part => part.type === "hour")?.value);
  const period = entry.allDay ? "" : hour < 6 || hour >= 22 ? "in der Nacht"
    : hour < 10 ? "am Morgen" : hour < 12 ? "am Vormittag" : hour < 13 ? "mittags"
    : hour < 15 ? "nach dem Mittagessen" : hour < 18 ? "am Nachmittag" : "am Abend";
  return {
    name: visitor?.name,
    image: visitor?.image && /^data:image\/(jpeg|png|webp|gif|avif);base64,/i.test(visitor.image)
      ? visitor.image : undefined,
    period,
    rescheduled: entry.visitRescheduled === true,
  };
}

export function calendarEntriesFromSnapshot(
  value: unknown
): DeviceCalendarEntry[] {
  if (!Array.isArray(value)) return [];

  const seenIds = new Set<string>();
  const entries: DeviceCalendarEntry[] = [];
  for (const candidate of value.slice(0, MAX_DEVICE_CALENDAR_ENTRIES)) {
    const entry = normalizeDeviceCalendarEntry(candidate);
    if (!entry || seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    entries.push(entry);
  }
  return entries;
}

export function calendarEntriesForLocalDay(
  entries: readonly DeviceCalendarEntry[],
  referenceDate: Date
): DeviceCalendarEntry[] {
  if (!Number.isFinite(referenceDate.getTime())) return [];

  const dayStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  ).getTime();
  const nextDayStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + 1
  ).getTime();
  const localDay = [
    referenceDate.getFullYear(),
    String(referenceDate.getMonth() + 1).padStart(2, "0"),
    String(referenceDate.getDate()).padStart(2, "0"),
  ].join("-");

  return entries
    .filter((entry) => {
      if (entry.allDay) {
        const startDay = entry.startAt.slice(0, 10);
        const endDay = entry.endAt?.slice(0, 10);
        return endDay && endDay > startDay
          ? localDay >= startDay && localDay < endDay
          : localDay === startDay;
      }
      const startAt = Date.parse(entry.startAt);
      if (!Number.isFinite(startAt)) return false;
      const endAt = entry.endAt ? Date.parse(entry.endAt) : startAt;
      if (!Number.isFinite(endAt) || endAt <= startAt) {
        return startAt >= dayStart && startAt < nextDayStart;
      }
      return startAt < nextDayStart && endAt > dayStart;
    })
    .sort((left, right) => {
      if (Boolean(left.allDay) !== Boolean(right.allDay)) {
        return left.allDay ? -1 : 1;
      }
      const timeDifference =
        Date.parse(left.startAt) - Date.parse(right.startAt);
      if (timeDifference) return timeDifference;
      const titleDifference = left.title.localeCompare(right.title, "de-DE", {
        numeric: true,
        sensitivity: "base",
      });
      return titleDifference || left.id.localeCompare(right.id);
    });
}

/** Select by the device's calendar date; all-day ICS dates stay date-only. */
export function calendarEntriesForDate(
  entries: readonly DeviceCalendarEntry[], day: string, timeZone: string,
): DeviceCalendarEntry[] {
  return entries.filter((entry) => {
    if (entry.allDay) {
      const start = entry.startAt.slice(0, 10);
      const end = entry.endAt?.slice(0, 10);
      return end && end > start ? start <= day && day < end : start === day;
    }
    const start = Date.parse(entry.startAt);
    if (!Number.isFinite(start)) return false;
    const end = entry.endAt ? Date.parse(entry.endAt) : start;
    const firstDay = deviceDateKey(new Date(start), timeZone);
    const lastDay = deviceDateKey(new Date(Number.isFinite(end) && end > start ? end - 1 : start), timeZone);
    return firstDay <= day && day <= lastDay;
  }).sort((left, right) => {
    if (Boolean(left.allDay) !== Boolean(right.allDay)) return left.allDay ? -1 : 1;
    return Date.parse(left.startAt) - Date.parse(right.startAt)
      || left.title.localeCompare(right.title, "de-DE", { numeric: true, sensitivity: "base" })
      || left.id.localeCompare(right.id);
  });
}

function stableColorIndex(value: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0) % FALLBACK_EVENT_COLORS.length;
}

export function calendarEventColor(entry: DeviceCalendarEntry): string {
  const configuredColor = entry.color?.trim();
  if (configuredColor && COLOR_PATTERN.test(configuredColor)) {
    return configuredColor.toUpperCase();
  }
  return FALLBACK_EVENT_COLORS[stableColorIndex(entry.id)];
}

export function calendarReminderLabel(minutesBefore: number | null): string {
  if (minutesBefore === null) return "Keine Erinnerung";
  if (minutesBefore === 0) return "Zum Terminbeginn";
  if (minutesBefore % (24 * 60) === 0) {
    const days = minutesBefore / (24 * 60);
    return `${days} ${days === 1 ? "Tag" : "Tage"} vorher`;
  }
  if (minutesBefore % 60 === 0) {
    const hours = minutesBefore / 60;
    return `${hours} ${hours === 1 ? "Stunde" : "Stunden"} vorher`;
  }
  return `${minutesBefore} ${
    minutesBefore === 1 ? "Minute" : "Minuten"
  } vorher`;
}

export function calendarReminderKey(entry: DeviceCalendarEntry): string {
  const startToken = encodeURIComponent(entry.startAt);
  const reminderToken = entry.reminderMinutesBefore ?? "none";
  return `calendar-reminder:v1:${entry.id.toLowerCase()}:${startToken}:${reminderToken}`;
}

function normalizedAcknowledgements(
  value: unknown
): CalendarReminderAcknowledgements {
  if (!isRecord(value)) return {};

  const entries = Object.entries(value)
    .flatMap(([key, acknowledgedAt]) => {
      if (!REMINDER_KEY_PATTERN.test(key) || key.length > 220) return [];
      const normalizedTimestamp = normalizedIsoUtc(acknowledgedAt);
      return normalizedTimestamp ? ([[key, normalizedTimestamp]] as const) : [];
    })
    .sort((left, right) => Date.parse(right[1]) - Date.parse(left[1]))
    .slice(0, MAX_ACKNOWLEDGEMENTS)
    .sort(([left], [right]) => left.localeCompare(right));

  return Object.fromEntries(entries);
}

export function parseCalendarReminderAcknowledgements(
  rawValue: string | null
): CalendarReminderAcknowledgements {
  if (!rawValue) return {};
  try {
    return normalizedAcknowledgements(JSON.parse(rawValue));
  } catch {
    return {};
  }
}

export function serializeCalendarReminderAcknowledgements(
  acknowledgements: CalendarReminderAcknowledgements
): string {
  return JSON.stringify(normalizedAcknowledgements(acknowledgements));
}

export function acknowledgeCalendarReminder(
  acknowledgements: CalendarReminderAcknowledgements,
  key: string,
  acknowledgedAt: Date
): CalendarReminderAcknowledgements {
  if (
    !REMINDER_KEY_PATTERN.test(key) ||
    !Number.isFinite(acknowledgedAt.getTime())
  ) {
    return normalizedAcknowledgements(acknowledgements);
  }
  return normalizedAcknowledgements({
    ...acknowledgements,
    [key]: acknowledgedAt.toISOString(),
  });
}

export function dueCalendarReminders(
  entries: readonly DeviceCalendarEntry[],
  now: Date,
  acknowledgements: CalendarReminderAcknowledgements = {}
): DueCalendarReminder[] {
  const nowTimestamp = now.getTime();
  if (!Number.isFinite(nowTimestamp)) return [];

  const seenKeys = new Set<string>();
  return entries
    .flatMap((entry): DueCalendarReminder[] => {
      if (entry.meetingCancelled || entry.reminderMinutesBefore === null) return [];
      const startTimestamp = Date.parse(entry.startAt);
      if (!Number.isFinite(startTimestamp)) return [];
      const reminderTimestamp =
        startTimestamp - entry.reminderMinutesBefore * 60_000;
      const elapsed = nowTimestamp - reminderTimestamp;
      if (elapsed < 0 || elapsed > CALENDAR_REMINDER_GRACE_MS) return [];

      const key = calendarReminderKey(entry);
      if (
        seenKeys.has(key) ||
        Object.prototype.hasOwnProperty.call(acknowledgements, key)
      ) {
        return [];
      }
      seenKeys.add(key);
      return [
        {
          key,
          entry,
          reminderAt: new Date(reminderTimestamp).toISOString(),
        },
      ];
    })
    .sort((left, right) => {
      const reminderDifference =
        Date.parse(left.reminderAt) - Date.parse(right.reminderAt);
      return reminderDifference || left.key.localeCompare(right.key);
    });
}

export function selectDueCalendarReminder(
  entries: readonly DeviceCalendarEntry[],
  now: Date,
  acknowledgements: CalendarReminderAcknowledgements = {}
): DueCalendarReminder | null {
  return dueCalendarReminders(entries, now, acknowledgements)[0] || null;
}
