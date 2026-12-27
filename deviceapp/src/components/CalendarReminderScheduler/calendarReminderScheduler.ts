import {
  calendarEntriesFromSnapshot,
  parseCalendarReminderAcknowledgements,
  serializeCalendarReminderAcknowledgements,
  type CalendarReminderAcknowledgements,
  type DueCalendarReminder,
} from "@/lib/calendarEvents";
import type { DeviceCalendarEntry } from "@/lib/devicePairing";

export const CALENDAR_CACHE_STORAGE_KEY =
  "avatarmediki.calendar.entries-cache.v1";
export const ACKNOWLEDGEMENTS_STORAGE_KEY_PREFIX =
  "avatarmediki.calendar.reminder-acknowledgements.v1:";
export const CALENDAR_REMINDER_SOURCE = "device-calendar";

const PROTECTED_NOTIFICATION_STATUSES = new Set([
  "warning",
  "error",
  "question",
  "analyzing",
]);

export type CalendarReminderStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type StoredCalendarSnapshot = {
  patientId: string;
  savedAt: string;
  entries: DeviceCalendarEntry[];
};

type ReminderDisplayInfo = {
  status?: string;
  [key: string]: unknown;
};

export type CalendarReminderInfo = ReminderDisplayInfo & {
  calendarReminderSource: typeof CALENDAR_REMINDER_SOURCE;
  calendarReminderPatientId: string;
  calendarReminderKey: string;
};

export type CalendarReminderDisplayDecision = "show" | "keep" | "clear";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function acknowledgementStorageKey(patientId: string): string {
  return `${ACKNOWLEDGEMENTS_STORAGE_KEY_PREFIX}${encodeURIComponent(
    patientId
  )}`;
}

export function loadCalendarSnapshot(
  storage: CalendarReminderStorage | null,
  patientId: string
): StoredCalendarSnapshot | null {
  if (!storage || !patientId) return null;

  try {
    const rawValue = storage.getItem(CALENDAR_CACHE_STORAGE_KEY);
    if (!rawValue) return null;
    const value = JSON.parse(rawValue) as unknown;
    if (
      !isRecord(value) ||
      value.patientId !== patientId ||
      typeof value.savedAt !== "string" ||
      !Number.isFinite(Date.parse(value.savedAt)) ||
      !Array.isArray(value.entries)
    ) {
      return null;
    }

    return {
      patientId,
      savedAt: new Date(value.savedAt).toISOString(),
      entries: calendarEntriesFromSnapshot(value.entries),
    };
  } catch {
    return null;
  }
}

export function saveCalendarSnapshot(
  storage: CalendarReminderStorage | null,
  patientId: string,
  entries: readonly DeviceCalendarEntry[],
  savedAt = new Date()
): boolean {
  if (!storage || !patientId || !Number.isFinite(savedAt.getTime()))
    return false;

  try {
    const snapshot: StoredCalendarSnapshot = {
      patientId,
      savedAt: savedAt.toISOString(),
      entries: calendarEntriesFromSnapshot(entries),
    };
    storage.setItem(CALENDAR_CACHE_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadCalendarReminderAcknowledgements(
  storage: CalendarReminderStorage | null,
  patientId: string
): CalendarReminderAcknowledgements {
  if (!storage || !patientId) return {};

  try {
    return parseCalendarReminderAcknowledgements(
      storage.getItem(acknowledgementStorageKey(patientId))
    );
  } catch {
    return {};
  }
}

export function saveCalendarReminderAcknowledgements(
  storage: CalendarReminderStorage | null,
  patientId: string,
  acknowledgements: CalendarReminderAcknowledgements
): boolean {
  if (!storage || !patientId) return false;

  try {
    storage.setItem(
      acknowledgementStorageKey(patientId),
      serializeCalendarReminderAcknowledgements(acknowledgements)
    );
    return true;
  } catch {
    return false;
  }
}

export function isCalendarReminderInfo(
  info: ReminderDisplayInfo | undefined
): info is CalendarReminderInfo {
  return (
    info?.calendarReminderSource === CALENDAR_REMINDER_SOURCE &&
    typeof info.calendarReminderPatientId === "string" &&
    typeof info.calendarReminderKey === "string"
  );
}

export function calendarReminderDisplayDecision({
  currentInfo,
  patientId,
  dueReminder,
  medicationIntakeActive,
}: {
  currentInfo: ReminderDisplayInfo | undefined;
  patientId: string | null;
  dueReminder: Pick<DueCalendarReminder, "key"> | null;
  medicationIntakeActive: boolean;
}): CalendarReminderDisplayDecision {
  if (isCalendarReminderInfo(currentInfo)) {
    if (
      medicationIntakeActive ||
      !patientId ||
      !dueReminder ||
      currentInfo.calendarReminderPatientId !== patientId ||
      currentInfo.calendarReminderKey !== dueReminder.key
    ) {
      return "clear";
    }
    return "keep";
  }

  if (medicationIntakeActive || !patientId || !dueReminder) return "keep";
  if (
    (currentInfo?.status &&
      PROTECTED_NOTIFICATION_STATUSES.has(currentInfo.status)) ||
    currentInfo?.status === "reminder"
  ) {
    return "keep";
  }
  return "show";
}

const DATE_FORMATTER = new Intl.DateTimeFormat("de-DE", {
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const TIME_FORMATTER = new Intl.DateTimeFormat("de-DE", {
  hour: "2-digit",
  minute: "2-digit",
});

export function calendarReminderDetails(entry: DeviceCalendarEntry): string {
  const startAt = new Date(entry.startAt);
  const allDayDate = entry.allDay
    ? new Date(
        startAt.getUTCFullYear(),
        startAt.getUTCMonth(),
        startAt.getUTCDate()
      )
    : startAt;
  return [
    `Datum: ${DATE_FORMATTER.format(allDayDate)}`,
    `Uhrzeit: ${entry.allDay ? "ganztägig" : `${TIME_FORMATTER.format(startAt)} Uhr`}`,
    `Ort: ${entry.location || "nicht angegeben"}`,
    ...(entry.notes ? [`Notiz: ${entry.notes}`] : []),
  ].join("\n");
}
