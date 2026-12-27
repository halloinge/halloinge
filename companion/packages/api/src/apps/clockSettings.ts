export const MAX_CLOCK_TIME_ZONE_LENGTH = 64;

export function isSupportedClockTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const timeZone = value.trim();
  if (!timeZone || timeZone.length > MAX_CLOCK_TIME_ZONE_LENGTH) return false;

  try {
    new Intl.DateTimeFormat('de-DE', { timeZone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function configuredClockTimeZone(value: unknown): string | null {
  return isSupportedClockTimeZone(value) ? value.trim() : null;
}

export type ClockDisplaySettings = {
  displayMode?: 'digital' | 'analog';
  textSize?: 'large' | 'extra-large';
  showSeconds?: boolean;
  showDate?: boolean;
  showWeekday?: boolean;
  dateFormat?: 'long' | 'numeric';
};

export function configuredClockSettings(value?: ClockDisplaySettings & { timeZone?: unknown } | null) {
  return {
    displayMode: value?.displayMode === 'analog' ? 'analog' as const : 'digital' as const,
    timeZone: configuredClockTimeZone(value?.timeZone),
    textSize: value?.textSize === 'large' ? 'large' as const : 'extra-large' as const,
    showSeconds: value?.showSeconds !== false,
    showDate: value?.showDate !== false,
    showWeekday: value?.showWeekday !== false,
    dateFormat: value?.dateFormat === 'numeric' ? 'numeric' as const : 'long' as const,
  };
}
