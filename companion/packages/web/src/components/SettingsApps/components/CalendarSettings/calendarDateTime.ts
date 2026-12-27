import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const DEFAULT_CALENDAR_TIME_ZONE = "Europe/Berlin";

const DATE_TIME_INPUT_PATTERN = "yyyy-MM-dd'T'HH:mm";
const DATE_TIME_INPUT_VALUE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function normalizeCalendarTimeZone(value: unknown): string {
  const candidate =
    typeof value === "string" && value.trim()
      ? value.trim()
      : DEFAULT_CALENDAR_TIME_ZONE;

  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: candidate }).format(
      new Date(0)
    );
    return candidate;
  } catch {
    return DEFAULT_CALENDAR_TIME_ZONE;
  }
}

export function calendarDateTimeInput(
  value: unknown,
  timeZone: string
): string {
  if (typeof value !== "string" && !(value instanceof Date)) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return formatInTimeZone(
    date,
    normalizeCalendarTimeZone(timeZone),
    DATE_TIME_INPUT_PATTERN
  );
}

export function calendarIsoDateTime(
  value: string,
  timeZone: string
): string | null {
  if (!DATE_TIME_INPUT_VALUE.test(value)) return null;
  const normalizedTimeZone = normalizeCalendarTimeZone(timeZone);
  const date = fromZonedTime(value, normalizedTimeZone);
  if (Number.isNaN(date.getTime())) return null;

  // datetime-local can represent wall-clock values that do not exist during
  // the spring DST transition. Reject them instead of silently shifting the
  // patient's appointment.
  if (
    formatInTimeZone(date, normalizedTimeZone, DATE_TIME_INPUT_PATTERN) !==
    value
  ) {
    return null;
  }

  return date.toISOString();
}

export function nextFullCalendarHour(
  timeZone: string,
  now = new Date()
): string {
  const normalizedTimeZone = normalizeCalendarTimeZone(timeZone);
  const startTimestamp = Number.isNaN(now.getTime())
    ? Date.now()
    : now.getTime();
  const firstFutureMinute =
    Math.floor(startTimestamp / 60_000) * 60_000 + 60_000;

  // Searching absolute minutes also handles half-hour/quarter-hour zones and
  // DST jumps without constructing a non-existent wall-clock hour.
  for (let offset = 0; offset <= 180; offset += 1) {
    const candidate = new Date(firstFutureMinute + offset * 60_000);
    const formatted = formatInTimeZone(
      candidate,
      normalizedTimeZone,
      DATE_TIME_INPUT_PATTERN
    );
    if (formatted.endsWith(":00")) return formatted;
  }

  return formatInTimeZone(
    new Date(startTimestamp + 60 * 60_000),
    normalizedTimeZone,
    DATE_TIME_INPUT_PATTERN
  );
}

// A day selected on the weekly overview is a date in the patient's zone.
export function calendarDraftStart(
  timeZone: string,
  day?: string,
  now = new Date()
): string {
  if (day && day > calendarDateTimeInput(now, timeZone).slice(0, 10)) {
    const morning = `${day}T09:00`;
    if (calendarIsoDateTime(morning, timeZone)) return morning;
  }
  return nextFullCalendarHour(timeZone, now);
}
