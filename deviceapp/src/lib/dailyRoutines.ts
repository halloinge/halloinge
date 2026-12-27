import type {
  DeviceDailyRoutine,
  DeviceDailyRoutineResponse,
} from "./devicePairing";

export const MAX_DEVICE_DAILY_ROUTINES = 24;
export const DAILY_ROUTINE_GRACE_MINUTES = 180;

const MAX_ROUTINE_STATE_RECORDS = 500;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const OPTION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const OCCURRENCE_KEY_PATTERN =
  /^daily-routine:v1:[0-9a-f-]{36}:\d{4}-\d{2}-\d{2}$/i;

export type DailyRoutineOccurrenceState = Record<
  string,
  { respondedAt?: string; snoozedUntil?: string }
>;

export type DueDailyRoutine = {
  key: string;
  occurrenceDate: string;
  routine: DeviceDailyRoutine;
};

export type PendingDailyRoutineResponse = DeviceDailyRoutineResponse & {
  occurrenceKey: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function requiredText(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maximum ? normalized : null;
}

function validTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    return null;
  }
  return new Date(value).toISOString();
}

export function normalizeDeviceDailyRoutine(
  value: unknown
): DeviceDailyRoutine | null {
  if (!isRecord(value)) return null;
  const id = requiredText(value.id, 36)?.toLowerCase();
  const title = requiredText(value.title, 120);
  const prompt = requiredText(value.prompt, 320);
  const time = requiredText(value.time, 5);
  const kind = value.kind === "check_in" || value.kind === "routine"
    ? value.kind
    : null;
  if (
    !id ||
    !UUID_PATTERN.test(id) ||
    !kind ||
    !title ||
    !prompt ||
    !time ||
    !TIME_PATTERN.test(time)
  ) {
    return null;
  }

  if (!Array.isArray(value.daysOfWeek)) return null;
  const daysOfWeek = [
    ...new Set(
      value.daysOfWeek.filter(
        (day): day is number =>
          Number.isInteger(day) && Number(day) >= 0 && Number(day) <= 6
      )
    ),
  ].sort((left, right) => left - right);
  if (!daysOfWeek.length) return null;

  if (!Array.isArray(value.responseOptions)) return null;
  const responseOptions: Array<{ id: string; label: string }> = [];
  const optionIds = new Set<string>();
  for (const candidate of value.responseOptions.slice(0, 5)) {
    if (!isRecord(candidate)) continue;
    const optionId = requiredText(candidate.id, 32)?.toLowerCase();
    const label = requiredText(candidate.label, 80);
    if (
      !optionId ||
      !OPTION_ID_PATTERN.test(optionId) ||
      optionIds.has(optionId) ||
      !label
    ) {
      continue;
    }
    optionIds.add(optionId);
    responseOptions.push({ id: optionId, label });
  }
  if (!responseOptions.length) return null;

  const snoozeMinutes =
    value.snoozeMinutes === null
      ? null
      : typeof value.snoozeMinutes === "number" &&
          Number.isInteger(value.snoozeMinutes) &&
          value.snoozeMinutes >= 5 &&
          value.snoozeMinutes <= 120
        ? value.snoozeMinutes
        : null;

  return {
    id,
    kind,
    title,
    prompt,
    time,
    daysOfWeek,
    enabled: value.enabled !== false,
    responseOptions,
    snoozeMinutes,
  };
}

export function dailyRoutinesFromSnapshot(value: unknown): DeviceDailyRoutine[] {
  if (!Array.isArray(value)) return [];
  const routines: DeviceDailyRoutine[] = [];
  const ids = new Set<string>();
  for (const candidate of value.slice(0, MAX_DEVICE_DAILY_ROUTINES)) {
    const routine = normalizeDeviceDailyRoutine(candidate);
    if (!routine || ids.has(routine.id)) continue;
    ids.add(routine.id);
    routines.push(routine);
  }
  return routines;
}

const WEEKDAY_BY_SHORT_NAME: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function routineLocalDateTime(
  value: Date,
  timeZone: string | null
): { date: string; weekday: number; minutes: number } | null {
  if (!Number.isFinite(value.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      ...(timeZone ? { timeZone } : {}),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(value);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const weekday = WEEKDAY_BY_SHORT_NAME[values.weekday];
    const hour = Number(values.hour);
    const minute = Number(values.minute);
    if (
      weekday === undefined ||
      !Number.isInteger(hour) ||
      !Number.isInteger(minute)
    ) {
      return null;
    }
    return {
      date: `${values.year}-${values.month}-${values.day}`,
      weekday,
      minutes: hour * 60 + minute,
    };
  } catch {
    return timeZone ? routineLocalDateTime(value, null) : null;
  }
}

export function dailyRoutineOccurrenceKey(
  routineId: string,
  occurrenceDate: string
): string {
  return `daily-routine:v1:${routineId.toLowerCase()}:${occurrenceDate}`;
}

function normalizedState(
  value: DailyRoutineOccurrenceState
): DailyRoutineOccurrenceState {
  const entries: Array<
    [string, { respondedAt?: string; snoozedUntil?: string }]
  > = [];
  Object.entries(value).forEach(([key, state]) => {
    if (!OCCURRENCE_KEY_PATTERN.test(key) || !isRecord(state)) return;
    const respondedAt = validTimestamp(state.respondedAt);
    const snoozedUntil = validTimestamp(state.snoozedUntil);
    if (!respondedAt && !snoozedUntil) return;
    entries.push([
      key,
      {
        ...(respondedAt ? { respondedAt } : {}),
        ...(snoozedUntil ? { snoozedUntil } : {}),
      },
    ]);
  });
  entries.sort(([, left], [, right]) =>
    String(right.respondedAt || right.snoozedUntil).localeCompare(
      String(left.respondedAt || left.snoozedUntil)
    )
  );
  return Object.fromEntries(entries.slice(0, MAX_ROUTINE_STATE_RECORDS));
}

export function parseDailyRoutineOccurrenceState(
  value: string | null
): DailyRoutineOccurrenceState {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed)
      ? normalizedState(parsed as DailyRoutineOccurrenceState)
      : {};
  } catch {
    return {};
  }
}

export function serializeDailyRoutineOccurrenceState(
  value: DailyRoutineOccurrenceState
): string {
  return JSON.stringify(normalizedState(value));
}

export function completeDailyRoutineOccurrence(
  state: DailyRoutineOccurrenceState,
  key: string,
  respondedAt: Date
): DailyRoutineOccurrenceState {
  if (!OCCURRENCE_KEY_PATTERN.test(key) || !Number.isFinite(respondedAt.getTime())) {
    return normalizedState(state);
  }
  return normalizedState({
    ...state,
    [key]: { respondedAt: respondedAt.toISOString() },
  });
}

export function snoozeDailyRoutineOccurrence(
  state: DailyRoutineOccurrenceState,
  key: string,
  snoozedUntil: Date
): DailyRoutineOccurrenceState {
  if (!OCCURRENCE_KEY_PATTERN.test(key) || !Number.isFinite(snoozedUntil.getTime())) {
    return normalizedState(state);
  }
  return normalizedState({
    ...state,
    [key]: { snoozedUntil: snoozedUntil.toISOString() },
  });
}

export function dueDailyRoutines(
  routines: readonly DeviceDailyRoutine[],
  now: Date,
  timeZone: string | null,
  state: DailyRoutineOccurrenceState = {}
): DueDailyRoutine[] {
  const local = routineLocalDateTime(now, timeZone);
  if (!local) return [];

  return routines
    .flatMap((routine): DueDailyRoutine[] => {
      if (!routine.enabled || !routine.daysOfWeek.includes(local.weekday)) {
        return [];
      }
      const [hours, minutes] = routine.time.split(":").map(Number);
      const scheduledMinutes = hours * 60 + minutes;
      const key = dailyRoutineOccurrenceKey(routine.id, local.date);
      const occurrenceState = state[key];
      if (occurrenceState?.respondedAt) return [];
      if (occurrenceState?.snoozedUntil) {
        return Date.parse(occurrenceState.snoozedUntil) <= now.getTime()
          ? [{ key, occurrenceDate: local.date, routine }]
          : [];
      }
      const lateness = local.minutes - scheduledMinutes;
      return lateness >= 0 && lateness <= DAILY_ROUTINE_GRACE_MINUTES
        ? [{ key, occurrenceDate: local.date, routine }]
        : [];
    })
    .sort((left, right) => left.routine.time.localeCompare(right.routine.time));
}

export function selectDueDailyRoutine(
  routines: readonly DeviceDailyRoutine[],
  now: Date,
  timeZone: string | null,
  state: DailyRoutineOccurrenceState = {}
): DueDailyRoutine | null {
  return dueDailyRoutines(routines, now, timeZone, state)[0] || null;
}

export function parsePendingDailyRoutineResponses(
  value: string | null
): PendingDailyRoutineResponse[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((candidate): PendingDailyRoutineResponse[] => {
      if (!isRecord(candidate)) return [];
      const occurrenceKey = requiredText(candidate.occurrenceKey, 120);
      const routine = normalizeDeviceDailyRoutine({
        id: candidate.routineId,
        kind: candidate.kind,
        title: candidate.title,
        prompt: candidate.prompt,
        time: candidate.scheduledTime,
        daysOfWeek: [0],
        enabled: true,
        responseOptions: [candidate.response],
        snoozeMinutes: null,
      });
      const occurrenceDate = requiredText(candidate.occurrenceDate, 10);
      const respondedAt = validTimestamp(candidate.respondedAt);
      if (
        !occurrenceKey ||
        !OCCURRENCE_KEY_PATTERN.test(occurrenceKey) ||
        !routine ||
        !occurrenceDate ||
        !/^\d{4}-\d{2}-\d{2}$/.test(occurrenceDate) ||
        !respondedAt
      ) {
        return [];
      }
      const rawTimeZone = candidate.timeZone;
      const timeZone = rawTimeZone === null
        ? null
        : requiredText(rawTimeZone, 64);
      if (rawTimeZone !== null && !timeZone) return [];
      return [{
        occurrenceKey,
        routineId: routine.id,
        kind: routine.kind,
        title: routine.title,
        prompt: routine.prompt,
        occurrenceDate,
        scheduledTime: routine.time,
        timeZone,
        response: routine.responseOptions[0],
        respondedAt,
      }];
    }).slice(-100);
  } catch {
    return [];
  }
}

export function serializePendingDailyRoutineResponses(
  value: readonly PendingDailyRoutineResponse[]
): string {
  const unique = new Map<string, PendingDailyRoutineResponse>();
  value.forEach((entry) => unique.set(entry.occurrenceKey, entry));
  return JSON.stringify([...unique.values()].slice(-100));
}
