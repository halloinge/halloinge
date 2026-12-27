/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import type { DeviceCalendarEntry } from "./devicePairing";
import {
  CALENDAR_REMINDER_GRACE_MS,
  acknowledgeCalendarReminder,
  calendarEntriesForLocalDay,
  calendarEntriesFromSnapshot,
  calendarEventColor,
  calendarReminderKey,
  calendarReminderLabel,
  calendarVisit,
  dueCalendarReminders,
  normalizeDeviceCalendarEntry,
  parseCalendarReminderAcknowledgements,
  selectDueCalendarReminder,
  serializeCalendarReminderAcknowledgements,
} from "./calendarEvents";

const BASE_ENTRY: DeviceCalendarEntry = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Hausarzttermin",
  startAt: "2026-08-15T08:00:00.000Z",
  reminderMinutesBefore: 15,
};

function entry(
  overrides: Partial<DeviceCalendarEntry> = {}
): DeviceCalendarEntry {
  return { ...BASE_ENTRY, ...overrides };
}

test("a cancelled weekly call survives calendar normalization without triggering a reminder", () => {
  const meeting = normalizeDeviceCalendarEntry(entry({
    meetingGuests: ["65a63cfdc48687aa35b8a97e"], meetingCancelled: true,
  }));
  assert.ok(meeting?.meetingCancelled);
  const due = new Date(Date.parse(BASE_ENTRY.startAt) - 15 * 60000);
  assert.deepEqual(dueCalendarReminders([meeting], due), []);
  assert.equal(dueCalendarReminders([{ ...meeting, meetingCancelled: false }], due).length, 1);
});

test("visits resolve the current photo, local time of day and changed time without copying contact data", () => {
  const visitor = {
    id: "65a63cfdc48687aa35b8a97e",
    kind: "memo" as const,
    name: "Leo",
    image: "data:image/png;base64,QQ==",
  };
  const visit = normalizeDeviceCalendarEntry({
    ...BASE_ENTRY,
    startAt: "2026-08-15T12:00:00Z",
    visitContactId: visitor.id,
    visitRescheduled: true,
    image: "https://example.org/stale.png",
  });
  assert.ok(visit);
  assert.equal("image" in visit, false);
  assert.deepEqual(calendarVisit(visit, [visitor], "Europe/Berlin"), {
    name: "Leo", image: visitor.image, period: "nach dem Mittagessen", rescheduled: true,
  });
  assert.equal(calendarVisit(visit, [visitor], "America/New_York")?.period, "am Morgen");
  assert.equal(calendarVisit(visit, [visitor], "Asia/Tokyo")?.period, "am Abend");
  assert.equal(calendarVisit(visit, [], "Europe/Berlin")?.image, undefined);
  assert.equal(calendarVisit({ ...visit, allDay: true }, [], "Europe/Berlin")?.period, "");
  assert.equal(calendarVisit(visit, [{ ...visitor, image: "https://example.org/avatar" }], "UTC")?.image, undefined);
  assert.deepEqual(normalizeDeviceCalendarEntry({
    ...BASE_ENTRY, visitContactId: "invalid", visitRescheduled: true,
  }), BASE_ENTRY);
  assert.equal(calendarVisit(BASE_ENTRY, [visitor], "UTC"), null);
});

test("normalizes a complete calendar entry to the device snapshot contract", () => {
  assert.deepEqual(
    normalizeDeviceCalendarEntry({
      id: "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",
      title: "  Physiotherapie  ",
      startAt: "2026-08-15T08:00:00Z",
      endAt: "2026-08-15T09:00:00.25Z",
      allDay: true,
      location: "  Therapiezentrum  ",
      notes: "   ",
      color: "#57a5ff",
      reminderMinutesBefore: 30,
    }),
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      title: "Physiotherapie",
      startAt: "2026-08-15T08:00:00.000Z",
      endAt: "2026-08-15T09:00:00.250Z",
      allDay: true,
      location: "Therapiezentrum",
      color: "#57A5FF",
      reminderMinutesBefore: 30,
    }
  );
});

test("rejects entries that violate required calendar invariants", () => {
  const valid = { ...BASE_ENTRY };
  assert.equal(normalizeDeviceCalendarEntry(null), null);
  assert.equal(
    normalizeDeviceCalendarEntry({ ...valid, id: "not-a-uuid" }),
    null
  );
  assert.equal(
    normalizeDeviceCalendarEntry({
      ...valid,
      id: "00000000-0000-0000-0000-000000000000",
    }),
    null
  );
  assert.equal(normalizeDeviceCalendarEntry({ ...valid, title: "  " }), null);
  assert.equal(
    normalizeDeviceCalendarEntry({
      ...valid,
      startAt: "2026-02-30T10:00:00.000Z",
    }),
    null
  );
  assert.equal(
    normalizeDeviceCalendarEntry({
      ...valid,
      endAt: "2026-08-15T07:59:59.000Z",
    }),
    null
  );
  assert.equal(normalizeDeviceCalendarEntry({ ...valid, color: "blue" }), null);
  assert.equal(
    normalizeDeviceCalendarEntry({ ...valid, allDay: "yes" }),
    null
  );
  assert.equal(
    normalizeDeviceCalendarEntry({
      ...valid,
      reminderMinutesBefore: 10_081,
    }),
    null
  );
  assert.equal(
    normalizeDeviceCalendarEntry({
      ...valid,
      reminderMinutesBefore: 1.5,
    }),
    null
  );
});

test("bounds and de-duplicates untrusted calendar entry snapshots", () => {
  const snapshots = Array.from({ length: 205 }, (_, index) => ({
    ...BASE_ENTRY,
    id: `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`,
    title: `Termin ${index}`,
  }));
  snapshots[1] = { ...snapshots[0], title: "Duplikat" };

  const normalized = calendarEntriesFromSnapshot([
    ...snapshots,
    { ...BASE_ENTRY, id: "invalid" },
  ]);

  assert.equal(normalized.length, 199);
  assert.equal(normalized[0].title, "Termin 0");
  assert.equal(
    normalized.some(({ title }) => title === "Duplikat"),
    false
  );
  assert.deepEqual(calendarEntriesFromSnapshot({ entries: snapshots }), []);
});

test("filters and sorts entries by the browser-local calendar day", () => {
  const selectedDay = new Date(2026, 7, 15, 12, 0, 0);
  const previousDay = new Date(2026, 7, 14, 23, 59, 0).toISOString();
  const morning = new Date(2026, 7, 15, 9, 0, 0).toISOString();
  const later = new Date(2026, 7, 15, 11, 30, 0).toISOString();
  const original = [
    entry({
      id: "33333333-3333-4333-8333-333333333333",
      title: "Später Termin",
      startAt: later,
    }),
    entry({
      id: "22222222-2222-4222-8222-222222222222",
      title: "Früher Termin",
      startAt: morning,
    }),
    entry({
      id: "44444444-4444-4444-8444-444444444444",
      title: "Vortag",
      startAt: previousDay,
    }),
  ];

  assert.deepEqual(
    calendarEntriesForLocalDay(original, selectedDay).map(({ title }) => title),
    ["Früher Termin", "Später Termin"]
  );
  assert.equal(original[0].title, "Später Termin");
  assert.deepEqual(
    calendarEntriesForLocalDay(original, new Date("invalid")),
    []
  );
});

test("includes appointments on every local day their time range overlaps", () => {
  const overnight = entry({
    startAt: new Date(2026, 7, 15, 23, 30).toISOString(),
    endAt: new Date(2026, 7, 16, 1, 0).toISOString(),
  });

  assert.deepEqual(
    calendarEntriesForLocalDay([overnight], new Date(2026, 7, 15, 12)).map(
      ({ id }) => id
    ),
    [overnight.id]
  );
  assert.deepEqual(
    calendarEntriesForLocalDay([overnight], new Date(2026, 7, 16, 12)).map(
      ({ id }) => id
    ),
    [overnight.id]
  );
  assert.deepEqual(
    calendarEntriesForLocalDay([overnight], new Date(2026, 7, 17, 12)),
    []
  );
});

test("groups all-day ICS dates independently from the browser timezone", () => {
  const allDay = entry({
    allDay: true,
    startAt: "2026-08-15T00:00:00.000Z",
    endAt: "2026-08-17T00:00:00.000Z",
  });

  assert.deepEqual(
    calendarEntriesForLocalDay([allDay], new Date(2026, 7, 15, 12)).map(
      ({ id }) => id
    ),
    [allDay.id]
  );
  assert.deepEqual(
    calendarEntriesForLocalDay([allDay], new Date(2026, 7, 16, 12)).map(
      ({ id }) => id
    ),
    [allDay.id]
  );
  assert.deepEqual(
    calendarEntriesForLocalDay([allDay], new Date(2026, 7, 17, 12)),
    []
  );
  assert.deepEqual(
    calendarEntriesForLocalDay(
      [
        entry({
          id: "22222222-2222-4222-8222-222222222222",
          startAt: new Date(2026, 7, 15, 8).toISOString(),
        }),
        allDay,
      ],
      new Date(2026, 7, 15, 12)
    ).map(({ id }) => id),
    [allDay.id, "22222222-2222-4222-8222-222222222222"]
  );
});

test("uses configured colors and deterministic palette fallbacks", () => {
  assert.equal(calendarEventColor(entry({ color: "#54c98b" })), "#54C98B");
  const fallback = calendarEventColor(entry({ color: undefined }));
  assert.match(fallback, /^#[0-9A-F]{6}$/);
  assert.equal(calendarEventColor(entry({ color: undefined })), fallback);
});

test("formats concise German reminder labels", () => {
  assert.equal(calendarReminderLabel(null), "Keine Erinnerung");
  assert.equal(calendarReminderLabel(0), "Zum Terminbeginn");
  assert.equal(calendarReminderLabel(1), "1 Minute vorher");
  assert.equal(calendarReminderLabel(15), "15 Minuten vorher");
  assert.equal(calendarReminderLabel(60), "1 Stunde vorher");
  assert.equal(calendarReminderLabel(120), "2 Stunden vorher");
  assert.equal(calendarReminderLabel(1_440), "1 Tag vorher");
  assert.equal(calendarReminderLabel(2_880), "2 Tage vorher");
});

test("builds a stable reminder key from event, occurrence, and offset", () => {
  const key = calendarReminderKey(BASE_ENTRY);
  assert.equal(key, calendarReminderKey({ ...BASE_ENTRY }));
  assert.notEqual(
    key,
    calendarReminderKey({ ...BASE_ENTRY, startAt: "2026-08-16T08:00:00.000Z" })
  );
  assert.notEqual(
    key,
    calendarReminderKey({ ...BASE_ENTRY, reminderMinutesBefore: 30 })
  );
});

test("selects unacknowledged due reminders inside the two-hour grace window", () => {
  const now = new Date("2026-08-15T10:00:00.000Z");
  const oldest = entry({
    id: "22222222-2222-4222-8222-222222222222",
    title: "Älterer Reminder",
    startAt: "2026-08-15T08:30:00.000Z",
    reminderMinutesBefore: 0,
  });
  const newest = entry({
    id: "33333333-3333-4333-8333-333333333333",
    title: "Neuer Reminder",
    startAt: "2026-08-15T10:10:00.000Z",
    reminderMinutesBefore: 15,
  });
  const future = entry({
    id: "44444444-4444-4444-8444-444444444444",
    startAt: "2026-08-15T10:30:00.000Z",
    reminderMinutesBefore: 0,
  });
  const silent = entry({
    id: "55555555-5555-4555-8555-555555555555",
    reminderMinutesBefore: null,
  });

  const due = dueCalendarReminders([newest, future, silent, oldest], now);
  assert.deepEqual(
    due.map(({ entry: dueEntry }) => dueEntry.title),
    ["Älterer Reminder", "Neuer Reminder"]
  );
  assert.equal(due[1].reminderAt, "2026-08-15T09:55:00.000Z");
  assert.equal(
    selectDueCalendarReminder([newest, oldest], now)?.entry.id,
    oldest.id
  );

  const acknowledgements = acknowledgeCalendarReminder({}, due[0].key, now);
  assert.equal(
    selectDueCalendarReminder([newest, oldest], now, acknowledgements)?.entry
      .id,
    newest.id
  );
});

test("includes the grace boundary and rejects reminders just beyond it", () => {
  const reminderAt = new Date("2026-08-15T08:00:00.000Z");
  const appointment = entry({
    startAt: reminderAt.toISOString(),
    reminderMinutesBefore: 0,
  });

  assert.equal(
    dueCalendarReminders(
      [appointment],
      new Date(reminderAt.getTime() + CALENDAR_REMINDER_GRACE_MS)
    ).length,
    1
  );
  assert.equal(
    dueCalendarReminders(
      [appointment],
      new Date(reminderAt.getTime() + CALENDAR_REMINDER_GRACE_MS + 1)
    ).length,
    0
  );
});

test("parses, serializes, and immutably adds acknowledgement records", () => {
  const key = calendarReminderKey(BASE_ENTRY);
  const source = { [key]: "2026-08-15T10:00:00Z" };
  const parsed = parseCalendarReminderAcknowledgements(JSON.stringify(source));
  assert.deepEqual(parsed, { [key]: "2026-08-15T10:00:00.000Z" });
  assert.deepEqual(parseCalendarReminderAcknowledgements("not-json"), {});
  assert.deepEqual(
    parseCalendarReminderAcknowledgements(
      JSON.stringify({ arbitrary: "2026-08-15T10:00:00.000Z" })
    ),
    {}
  );
  assert.equal(
    serializeCalendarReminderAcknowledgements(parsed),
    JSON.stringify(parsed)
  );

  const nextKey = calendarReminderKey({
    ...BASE_ENTRY,
    startAt: "2026-08-16T08:00:00.000Z",
  });
  const next = acknowledgeCalendarReminder(
    parsed,
    nextKey,
    new Date("2026-08-16T08:00:00.000Z")
  );
  assert.equal(Object.hasOwn(parsed, nextKey), false);
  assert.equal(next[nextKey], "2026-08-16T08:00:00.000Z");
});
