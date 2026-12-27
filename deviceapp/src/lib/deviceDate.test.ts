import assert from "node:assert/strict";
import test from "node:test";
import { addCalendarDays, calendarDate, deviceDateKey } from "./deviceDate";
import { calendarEntriesForDate } from "./calendarEvents";
import type { DeviceCalendarEntry } from "./devicePairing";

test("start screen and calendar use the same date despite a different OS timezone", () => {
  const now = new Date("2026-12-31T23:30:00Z");
  assert.equal(deviceDateKey(now, "Europe/Berlin"), "2027-01-01");
  assert.equal(
    calendarDate(now, "Europe/Berlin").toISOString(),
    "2027-01-01T00:00:00.000Z"
  );
  assert.equal(deviceDateKey(now, "America/Los_Angeles"), "2026-12-31");
  assert.equal(
    addCalendarDays(calendarDate(now, "Europe/Berlin"), -1).toISOString(),
    "2026-12-31T00:00:00.000Z"
  );
});

test("calendar grouping uses the selected timezone and excludes an end at midnight", () => {
  const event: DeviceCalendarEntry = {
    id: "visit",
    title: "Besuch",
    startAt: "2026-07-01T22:30:00Z",
    reminderMinutesBefore: null,
  };
  assert.equal(
    calendarEntriesForDate([event], "2026-07-02", "Europe/Berlin").length,
    1
  );
  assert.equal(
    calendarEntriesForDate([event], "2026-07-01", "Europe/Berlin").length,
    0
  );
  assert.equal(
    calendarEntriesForDate([event], "2026-07-01", "America/Los_Angeles").length,
    1
  );
  const overnight = {
    ...event,
    startAt: "2026-07-01T20:00:00Z",
    endAt: "2026-07-01T22:00:00Z",
  };
  assert.equal(
    calendarEntriesForDate([overnight], "2026-07-02", "Europe/Berlin").length,
    0
  );
  const allDay = { ...event, startAt: "2026-07-02T00:00:00Z", allDay: true };
  assert.equal(
    calendarEntriesForDate([allDay], "2026-07-02", "America/Los_Angeles")
      .length,
    1
  );
});
