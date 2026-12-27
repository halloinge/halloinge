import test from "node:test";
import assert from "node:assert/strict";
import { isQuietTime, quietHoursSchema } from "./quietHours";
import { deviceSettingsFromSnapshot } from "@/store/deviceSettingsApi";

const hours = {
  weekdays: { start: "22:30", end: "06:00" },
  weekend: { start: "23:00", end: "08:00" },
  showClock: true,
};

test("the device time zone and start day determine the end of each night", () => {
  const quiet = (iso: string) => isQuietTime(hours, new Date(iso), "Europe/Berlin");
  assert.equal(quiet("2026-03-27T21:29:00Z"), false);
  assert.equal(quiet("2026-03-27T21:30:00Z"), true);
  assert.equal(quiet("2026-03-28T04:59:00Z"), true);
  assert.equal(quiet("2026-03-28T05:00:00Z"), false);
  assert.equal(quiet("2026-03-28T21:30:00Z"), false);
  assert.equal(quiet("2026-03-29T05:59:00Z"), true); // DST starts this night
  assert.equal(quiet("2026-03-29T06:00:00Z"), false);
  assert.equal(quiet("2026-03-30T05:59:00Z"), true);
  assert.equal(quiet("2026-03-30T06:00:00Z"), false);
});

test("same-day periods, disabled weekends and legacy defaults", () => {
  const sameDay = { ...hours, weekdays: { start: "12:00", end: "14:00" }, weekend: null };
  assert.equal(isQuietTime(sameDay, new Date("2026-03-27T12:00:00Z"), "UTC"), true);
  assert.equal(isQuietTime(sameDay, new Date("2026-03-27T14:00:00Z"), "UTC"), false);
  assert.equal(isQuietTime(sameDay, new Date("2026-03-28T12:00:00Z"), "UTC"), false);
  assert.equal(isQuietTime(undefined, new Date(), "UTC"), false);
});

test("device snapshots preserve valid hours and reject malformed changes", () => {
  const snapshot = (quietHours: unknown) => deviceSettingsFromSnapshot({
    weather: { location: null }, photoGallery: { autoPlay: true, slideDurationSeconds: 10, quietHours },
  });
  assert.deepEqual(snapshot(hours)?.photoGallery?.quietHours, hours);
  for (const end of ["24:00", "12:60", "22:30", "5:00"]) {
    const invalid = { ...hours, weekdays: { start: "22:30", end } };
    assert.equal(quietHoursSchema.safeParse(invalid).success, false);
    assert.equal(snapshot(invalid), null);
  }
});
