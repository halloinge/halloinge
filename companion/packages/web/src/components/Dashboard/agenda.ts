import { formatInTimeZone } from "date-fns-tz";

type EventTime = { startAt: string; endAt?: string };

export function meetingReminderDue(entry: EventTime & { id: string; meetingCancelled?: boolean }, invited: readonly string[], now: number) {
  const start = Date.parse(entry.startAt);
  const end = entry.endAt ? Date.parse(entry.endAt) : Infinity;
  return !entry.meetingCancelled && invited.includes(entry.id) && Math.abs(start - now) <= 5 * 60000 && now < end;
}

// Calendar days belong to the patient. Count dates in UTC after extracting
// their local day so that a DST change cannot repeat or skip a day.
export function agendaDays(now: Date, zone: string, locale: string) {
  const localDay = formatInTimeZone(now, zone, "yyyy-MM-dd");
  const start = Date.parse(localDay);
  const short = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "short",
  });
  const full = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "full",
  });
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start + index * 86400000);
    return {
      key: date.toISOString().slice(0, 10),
      number: date.getUTCDate(),
      weekday: short.format(date).replace(/\.$/, ""),
      label: full.format(date),
    };
  });
}

export function entriesOnDay<T extends EventTime>(
  entries: T[],
  day: string,
  zone: string
) {
  return entries.filter(({ startAt, endAt }) => {
    const start = Date.parse(startAt);
    const end = endAt ? Date.parse(endAt) : start;
    const first = formatInTimeZone(start, zone, "yyyy-MM-dd");
    const last =
      end > start ? formatInTimeZone(end - 1, zone, "yyyy-MM-dd") : first;
    return first <= day && last >= day;
  });
}
