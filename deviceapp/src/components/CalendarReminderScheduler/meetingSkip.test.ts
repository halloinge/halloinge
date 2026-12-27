import { strict as assert } from "node:assert";
import test from "node:test";
import { isSkipped, meetingOccurrence, skipOccurrence } from "./meetingSkip";

test("skipping this week survives a reminder edit and leaves later dates untouched", () => {
  let stored = "";
  Object.defineProperty(globalThis, "window", { configurable: true, value: new EventTarget() });
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => stored,
    setItem: (_: string, value: string) => { stored = value; },
  } });
  const entry = { id: "coffee", startAt: "2026-03-25T14:00:00Z", reminderMinutesBefore: 5 };
  const key = meetingOccurrence(entry);
  assert.equal(skipOccurrence(key, true), true);
  entry.reminderMinutesBefore = 15;
  assert.equal(isSkipped(meetingOccurrence(entry)), true);
  assert.equal(isSkipped(meetingOccurrence({ ...entry, startAt: "2026-04-01T13:00:00Z" })), false);
  assert.equal(skipOccurrence(key, false), true);
  assert.equal(isSkipped(key), false);
});
