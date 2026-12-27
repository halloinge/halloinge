import { expect, test } from "vitest";
import {
  agendaDays,
  entriesOnDay,
  meetingReminderDue,
} from "../../src/components/Dashboard/agenda";

test("only invited guests see the reminder within five minutes and before the meeting ends", () => {
  const event = { id: "coffee", startAt: "2026-04-01T13:00:00Z" };
  const start = Date.parse(event.startAt);
  expect(meetingReminderDue(event, ["coffee"], start - 300001)).toBe(false);
  expect(meetingReminderDue(event, ["coffee"], start - 300000)).toBe(true);
  expect(meetingReminderDue(event, [], start)).toBe(false);
  expect(meetingReminderDue({ ...event, meetingCancelled: true }, ["coffee"], start)).toBe(false);
  expect(meetingReminderDue(event, ["coffee"], start + 300001)).toBe(false);
  expect(meetingReminderDue({ ...event, endAt: "2026-04-01T13:01:00Z" }, ["coffee"], start + 60000)).toBe(false);
});

test("the seven dates start on the patient's local day across a clock change", () => {
  const now = new Date("2026-03-28T23:30:00Z");
  const days = agendaDays(now, "Europe/Berlin", "de");
  expect(days.map((day) => day.key)).toEqual([
    "2026-03-29",
    "2026-03-30",
    "2026-03-31",
    "2026-04-01",
    "2026-04-02",
    "2026-04-03",
    "2026-04-04",
  ]);
  expect(agendaDays(now, "America/New_York", "en")[0].key).toBe("2026-03-28");
});

test("midnight ends the previous day, while multi-day and open-ended entries still appear", () => {
  const startAt = "2026-10-24T11:00:00Z";
  const entries = [
    { startAt, endAt: "2026-10-24T22:00:00Z" },
    { startAt, endAt: "2026-10-25T10:00:00Z" },
    { startAt: "2026-10-24T23:00:00Z" },
  ];
  expect(entriesOnDay(entries, "2026-10-25", "Europe/Berlin")).toEqual(
    entries.slice(1)
  );
  expect(entriesOnDay(entries, "2026-10-26", "Europe/Berlin")).toHaveLength(0);
});
