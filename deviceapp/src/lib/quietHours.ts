import { z } from "zod";

const localTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const period = z.object({ start: localTime, end: localTime })
  .refine(({ start, end }) => start !== end);
export const quietHoursSchema = z.object({
  weekdays: period.nullable(),
  weekend: period.nullable(),
  showClock: z.boolean(),
});
export type QuietHours = z.infer<typeof quietHoursSchema>;

/** Overnight periods belong to the day they start, including Friday and Sunday. */
export function isQuietTime(hours: QuietHours | undefined, now: Date, timeZone: string): boolean {
  if (!hours) return false;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: string) => parts.find(part => part.type === type)?.value;
  const day = value("weekday");
  const time = `${value("hour")}:${value("minute")}`;
  const today = day === "Sat" || day === "Sun" ? hours.weekend : hours.weekdays;
  const yesterday = day === "Sun" || day === "Mon" ? hours.weekend : hours.weekdays;
  return Boolean(
    (today && time >= today.start && (today.end < today.start || time < today.end)) ||
    (yesterday && yesterday.end < yesterday.start && time < yesterday.end),
  );
}
