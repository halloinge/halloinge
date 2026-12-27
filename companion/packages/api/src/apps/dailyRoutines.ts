export const MAX_DAILY_ROUTINES = 24;
export const MAX_DAILY_ROUTINE_OPTIONS = 5;

export const DAILY_ROUTINE_KINDS = ['check_in', 'routine'] as const;
export type DailyRoutineKind = (typeof DAILY_ROUTINE_KINDS)[number];

export interface DailyRoutineResponseOption {
  id: string;
  label: string;
}

export interface DailyRoutineSettings {
  id: string;
  kind: DailyRoutineKind;
  title: string;
  prompt: string;
  time: string;
  daysOfWeek: number[];
  enabled: boolean;
  responseOptions: DailyRoutineResponseOption[];
  snoozeMinutes: number | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const OPTION_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/i;

function normalizedText(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maximum ? normalized : null;
}

export function configuredDailyRoutines(value: unknown): DailyRoutineSettings[] {
  if (!Array.isArray(value)) return [];

  const routines: DailyRoutineSettings[] = [];
  const seen = new Set<string>();
  for (const candidate of value) {
    if (routines.length >= MAX_DAILY_ROUTINES) break;
    if (!candidate || typeof candidate !== 'object') continue;
    const entry = candidate as Record<string, unknown>;
    const id = normalizedText(entry.id, 36)?.toLowerCase();
    const title = normalizedText(entry.title, 120);
    const prompt = normalizedText(entry.prompt, 320);
    const time = normalizedText(entry.time, 5);
    const kind = DAILY_ROUTINE_KINDS.includes(entry.kind as DailyRoutineKind)
      ? (entry.kind as DailyRoutineKind)
      : null;
    if (!id || !UUID_PATTERN.test(id) || seen.has(id) || !title || !prompt || !time || !TIME_PATTERN.test(time) || !kind) {
      continue;
    }

    const daysOfWeek = Array.isArray(entry.daysOfWeek)
      ? [...new Set(entry.daysOfWeek.filter((day): day is number => Number.isInteger(day) && Number(day) >= 0 && Number(day) <= 6))]
      : [];
    if (!daysOfWeek.length) continue;

    const optionIds = new Set<string>();
    const responseOptions: DailyRoutineResponseOption[] = [];
    if (Array.isArray(entry.responseOptions)) {
      for (const candidateOption of entry.responseOptions) {
        if (responseOptions.length >= MAX_DAILY_ROUTINE_OPTIONS) break;
        if (!candidateOption || typeof candidateOption !== 'object') continue;
        const option = candidateOption as Record<string, unknown>;
        const optionId = normalizedText(option.id, 32)?.toLowerCase();
        const label = normalizedText(option.label, 80);
        if (!optionId || !OPTION_ID_PATTERN.test(optionId) || optionIds.has(optionId) || !label) continue;
        optionIds.add(optionId);
        responseOptions.push({ id: optionId, label });
      }
    }
    if (!responseOptions.length) continue;

    const snoozeMinutes =
      entry.snoozeMinutes === null
        ? null
        : typeof entry.snoozeMinutes === 'number' &&
            Number.isInteger(entry.snoozeMinutes) &&
            entry.snoozeMinutes >= 5 &&
            entry.snoozeMinutes <= 120
          ? entry.snoozeMinutes
          : null;

    seen.add(id);
    routines.push({
      id,
      kind,
      title,
      prompt,
      time,
      daysOfWeek: daysOfWeek.sort((left, right) => left - right),
      enabled: entry.enabled !== false,
      responseOptions,
      snoozeMinutes,
    });
  }

  return routines;
}
