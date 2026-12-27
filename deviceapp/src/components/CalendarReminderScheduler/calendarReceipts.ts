import { calendarReminderKey, type CalendarReminderAcknowledgements } from "@/lib/calendarEvents";
import type { DeviceCalendarEntry } from "@/lib/devicePairing";

// Only resend confirmations for the exact reminder version still on the device.
export function calendarReceipts(
  entries: readonly DeviceCalendarEntry[],
  acknowledgements: CalendarReminderAcknowledgements,
  now = Date.now(),
) {
  return entries.flatMap((entry) => {
    const { id, startAt, reminderMinutesBefore } = entry;
    if (reminderMinutesBefore === null) return [];
    const acknowledgedAt = acknowledgements[calendarReminderKey(entry)];
    if (!acknowledgedAt || Date.parse(acknowledgedAt) < now - 30 * 86400000) return [];
    return [{ id, startAt, reminderMinutesBefore, acknowledgedAt }];
  });
}
