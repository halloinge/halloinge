import { addCalendarDays, deviceDateKey } from "@/lib/deviceDate";
import { DEFAULT_TIME_ZONE } from "@/lib/deviceTimeZone";
import type { DeviceCalendarEntry } from "@/lib/devicePairing";

export function homeScreenDateKey(
  date: Date,
  timeZone: string | undefined
): string {
  return deviceDateKey(date, timeZone || DEFAULT_TIME_ZONE);
}

function allDayDateKey(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match?.[1] || null;
}

function entrySortTimestamp(entry: DeviceCalendarEntry, now: Date): number {
  const start = Date.parse(entry.startAt);
  if (!Number.isFinite(start)) return Number.POSITIVE_INFINITY;

  if (!entry.allDay) {
    const end = entry.endAt ? Date.parse(entry.endAt) : Number.NaN;
    if (start <= now.getTime() && Number.isFinite(end) && end > now.getTime()) {
      return now.getTime();
    }
  }

  return start;
}

function isCurrentOrUpcomingEntry(
  entry: DeviceCalendarEntry,
  now: Date,
  timeZone: string | undefined
): boolean {
  if (entry.allDay) {
    const today = homeScreenDateKey(now, timeZone);
    const startDay = allDayDateKey(entry.startAt);
    const endDay = entry.endAt ? allDayDateKey(entry.endAt) : null;
    if (!startDay) return false;

    // Calendar end dates for multi-day all-day events are exclusive.
    return endDay && endDay > startDay ? endDay > today : startDay >= today;
  }

  const start = Date.parse(entry.startAt);
  if (!Number.isFinite(start)) return false;
  const end = entry.endAt ? Date.parse(entry.endAt) : Number.NaN;
  return (
    start >= now.getTime() || (Number.isFinite(end) && end > now.getTime())
  );
}

export function nextHomeScreenCalendarEntry(
  entries: readonly DeviceCalendarEntry[],
  now: Date,
  timeZone: string | undefined
): DeviceCalendarEntry | null {
  return (
    [...entries]
      .filter((entry) => !entry.meetingCancelled && isCurrentOrUpcomingEntry(entry, now, timeZone))
      .sort((left, right) => {
        const timeDifference =
          entrySortTimestamp(left, now) - entrySortTimestamp(right, now);
        if (timeDifference) return timeDifference;
        return left.title.localeCompare(right.title, "de-DE", {
          numeric: true,
          sensitivity: "base",
        });
      })[0] || null
  );
}

function dayLabel(date: Date, now: Date, timeZone: string | undefined): string {
  const today = homeScreenDateKey(now, timeZone);
  const tomorrow = addCalendarDays(new Date(`${today}T00:00:00Z`), 1)
    .toISOString()
    .slice(0, 10);
  const entryDay = homeScreenDateKey(date, timeZone);
  if (entryDay === today) return "Heute";
  if (entryDay === tomorrow) return "Morgen";
  return new Intl.DateTimeFormat("de-DE", {
    timeZone,
    weekday: "long",
    day: "2-digit",
    month: "long",
  }).format(date);
}

function timeLabel(date: Date, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function homeScreenCalendarEntryWhen(
  entry: DeviceCalendarEntry,
  now: Date,
  timeZone: string | undefined
): string {
  const start = new Date(entry.startAt);
  if (!Number.isFinite(start.getTime())) return "";

  if (entry.allDay) {
    const today = homeScreenDateKey(now, timeZone);
    const startDay = allDayDateKey(entry.startAt);
    const endDay = entry.endAt ? allDayDateKey(entry.endAt) : null;
    const isActiveToday = Boolean(
      startDay &&
        startDay <= today &&
        (endDay && endDay > startDay ? today < endDay : startDay === today)
    );
    if (!startDay) return "";
    const label = isActiveToday
      ? "Heute"
      : dayLabel(
          new Date(`${startDay}T00:00:00Z`),
          new Date(`${today}T00:00:00Z`),
          "UTC"
        );
    return `${label} · ganztägig`;
  }

  const end = entry.endAt ? new Date(entry.endAt) : null;
  const isOngoing = Boolean(
    start.getTime() <= now.getTime() &&
      end &&
      Number.isFinite(end.getTime()) &&
      end.getTime() > now.getTime()
  );
  if (isOngoing && end) return `Jetzt · bis ${timeLabel(end, timeZone)} Uhr`;

  return `${dayLabel(start, now, timeZone)} um ${timeLabel(
    start,
    timeZone
  )} Uhr`;
}
