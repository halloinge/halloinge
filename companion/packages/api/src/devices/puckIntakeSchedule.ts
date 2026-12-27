import { createHash } from 'node:crypto';
import { formatInTimeZone, zonedTimeToUtc } from 'date-fns-tz';

export type PuckIntakeSettings = {
  triggerSource?: 'anabox' | 'puck';
  puckAddress?: string | null;
  dailyTimes?: string[];
  timeZone?: string;
};

// Local wall-clock times remain stable across daylight saving changes.
export function puckIntakeSchedule(patient: string, settings: PuckIntakeSettings, now = new Date()) {
  const timeZone = settings.timeZone || 'Europe/Berlin';
  const today = formatInTimeZone(now, timeZone, 'yyyy-MM-dd');
  const entries: Array<{
    key: string;
    scheduledAt: string;
    names: string[];
    calendarIds: string[];
    cupRemovedAt: string | null;
    triggerSource: 'puck';
  }> = [];
  for (let offset = -1; offset <= 1; offset++) {
    const day = new Date(`${today}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + offset);
    for (const time of [...new Set(settings.dailyTimes || [])].sort()) {
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) continue;
      const local = `${day.toISOString().slice(0, 10)}T${time}`;
      const date = zonedTimeToUtc(local, timeZone);
      // Non-existent spring-forward times are not silently moved to another dose.
      if (formatInTimeZone(date, timeZone, "yyyy-MM-dd'T'HH:mm") !== local) continue;
      const scheduledAt = date.toISOString();
      entries.push({
        key: createHash('sha256').update(`puck:${patient}:${scheduledAt}`).digest('hex'),
        scheduledAt,
        names: ['Medikamente aus dem Medikamentenspender'],
        calendarIds: [],
        cupRemovedAt: null,
        triggerSource: 'puck',
      });
    }
  }
  return { connected: Boolean(settings.puckAddress), timeZone, medicationPlan: [], entries };
}

export function acceptsPuckTrigger(input: {
  settings: PuckIntakeSettings & { enabled?: boolean; timeoutMinutes?: number };
  occurrence?: { scheduledAt: string } | null;
  existing?: {
    isTest?: boolean;
    trigger?: unknown;
    cupReceivedAt?: string;
    analysis?: unknown;
    feedback?: unknown;
    problem?: string;
  } | null;
  signal: { address: string; at: string; test: boolean };
  now: number;
}) {
  const { settings, occurrence, existing, signal, now } = input;
  const at = Date.parse(signal.at),
    due = Date.parse(occurrence?.scheduledAt || '');
  return (
    settings.enabled === true &&
    settings.triggerSource === 'puck' &&
    settings.puckAddress === signal.address &&
    !signal.test &&
    !existing?.isTest &&
    !existing?.trigger &&
    !existing?.cupReceivedAt &&
    !existing?.analysis &&
    !existing?.feedback &&
    !existing?.problem &&
    Number.isFinite(at) &&
    at <= now + 2000 &&
    now - at <= 15_000 &&
    at >= due &&
    now < due + (settings.timeoutMinutes || 60) * 60_000
  );
}
