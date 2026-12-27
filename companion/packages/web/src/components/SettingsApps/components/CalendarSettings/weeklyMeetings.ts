import { calendarIsoDateTime } from "./calendarDateTime";

// Shift the wall-clock date first, then resolve in the profile's time zone.
// Adding 168 hours to a UTC timestamp would move the meeting at DST.
export function weeklyOccurrence(value: string, weeks: number, timeZone: string) {
  if (!calendarIsoDateTime(value, timeZone)) return null;
  const wall = new Date(value + ":00Z");
  wall.setUTCDate(wall.getUTCDate() + 7 * weeks);
  const local = wall.toISOString().slice(0, 16);
  return calendarIsoDateTime(local, timeZone) ? local : null;
}
