import assert from "node:assert/strict";
import test from "node:test";
import { calendarReceipts } from "./calendarReceipts";
import { acknowledgeCalendarReminder, calendarReminderKey } from "@/lib/calendarEvents";

test("offline confirmations only replay against the original reminder version", () => {
  const entry = {
    id: "9ba7b77e-9825-4cf3-84fc-73bf82f590eb",
    title: "Test", startAt: "2026-03-16T09:00:00.000Z", reminderMinutesBefore: 5,
  };
  const time = new Date("2026-03-16T08:55:30.000Z");
  const saved = acknowledgeCalendarReminder({}, calendarReminderKey(entry), time);
  const retry = (changes = {}, delay = 30000) =>
    calendarReceipts([{ ...entry, ...changes }], saved, time.getTime() + delay);
  assert.deepEqual(retry(), [{ id: entry.id, startAt: entry.startAt,
    reminderMinutesBefore: 5, acknowledgedAt: time.toISOString() }]);
  assert.deepEqual(retry(), retry({}, 60000));
  assert.deepEqual(retry({ reminderMinutesBefore: null }), []);
  assert.deepEqual(retry({ reminderMinutesBefore: 10 }), []);
  assert.deepEqual(retry({ startAt: "2026-03-16T10:00:00.000Z" }), []);
  assert.deepEqual(retry({}, 31 * 86400000), []);
});
