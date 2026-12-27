import { useSyncExternalStore } from "react";

const STORAGE_KEY = "device-time-zone";
const CHANGE_EVENT = "device-time-zone-changed";
export const DEFAULT_TIME_ZONE = "Europe/Berlin";

export function validTimeZone(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: value.trim() });
    return value.trim();
  } catch {
    return null;
  }
}

export function resolveDeviceTimeZone(
  local: unknown,
  companion: unknown
): string {
  return validTimeZone(local) || validTimeZone(companion) || DEFAULT_TIME_ZONE;
}

function readTimeZone(): string | null {
  try {
    return validTimeZone(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

export function setDeviceTimeZone(value: string) {
  const timeZone = validTimeZone(value);
  if (value && !timeZone) throw new Error("Ungültige Zeitzone");
  if (timeZone) window.localStorage.setItem(STORAGE_KEY, timeZone);
  else window.localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useDeviceTimeZone(companion?: string | null) {
  const local = useSyncExternalStore(subscribe, readTimeZone, () => null);
  return { local, timeZone: resolveDeviceTimeZone(local, companion) };
}

export function availableTimeZones(): string[] {
  const intl = Intl as typeof Intl & {
    supportedValuesOf?: (key: "timeZone") => string[];
  };
  return [
    ...new Set([
      DEFAULT_TIME_ZONE,
      "UTC",
      ...(intl.supportedValuesOf?.("timeZone") || [
        "Europe/Vienna",
        "Europe/Zurich",
        "Europe/London",
        "America/New_York",
        "Asia/Tokyo",
      ]),
    ]),
  ].sort();
}
