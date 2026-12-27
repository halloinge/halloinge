import assert from "node:assert/strict";
import test from "node:test";
import { resolveDeviceTimeZone, validTimeZone } from "./deviceTimeZone";

test("local preference overrides Companion; missing or invalid values fall back safely", () => {
  assert.equal(
    resolveDeviceTimeZone("Europe/London", "Europe/Berlin"),
    "Europe/London"
  );
  assert.equal(resolveDeviceTimeZone(null, "Europe/Zurich"), "Europe/Zurich");
  assert.equal(resolveDeviceTimeZone("Invalid/Zone", null), "Europe/Berlin");
  assert.equal(validTimeZone(" Europe/Berlin "), "Europe/Berlin");
});

test("Berlin clock follows daylight saving transitions and local calendar date", () => {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone: resolveDeviceTimeZone(null, null),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  assert.equal(format.format(new Date("2026-03-29T00:30:00Z")), "01:30");
  assert.equal(format.format(new Date("2026-03-29T01:30:00Z")), "03:30");
  assert.equal(format.format(new Date("2026-10-25T00:30:00Z")), "02:30");
  assert.equal(format.format(new Date("2026-10-25T01:30:00Z")), "02:30");
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
  });
  assert.equal(date.format(new Date("2026-07-01T23:30:00Z")), "02");
});
