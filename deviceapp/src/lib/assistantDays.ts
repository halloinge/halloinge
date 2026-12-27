import { addCalendarDays, calendarDate } from "./deviceDate";

export type DailyCounts = Record<string, number>;
export function lastMonth(raw: string | null, now: Date, zone: string): DailyCounts {
  let parsed: unknown;
  try { parsed = JSON.parse(raw || "{}"); } catch { parsed = {}; }
  const today = calendarDate(now, zone);
  const result: DailyCounts = {};
  for (let offset = 0; offset < 30; offset++) {
    const day = addCalendarDays(today, -offset).toISOString().slice(0, 10);
    const value = typeof parsed === "object" && parsed ? (parsed as Record<string, unknown>)[day] : null;
    result[day] = typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 86400 ? value : 0;
  }
  return result;
}

export const usagePrefix = "inge.assistant-days.v1:";
export function readCounts(patient: string, now: Date, zone: string, increment = false) {
  const key = usagePrefix + patient;
  const raw = localStorage.getItem(key);
  if (!patient || raw === null) return null;
  const counts = lastMonth(raw, now, zone);
  if (increment) counts[Object.keys(counts)[0]]++;
  const updated = JSON.stringify(counts);
  if (updated !== raw) localStorage.setItem(key, updated);
  return counts;
}
