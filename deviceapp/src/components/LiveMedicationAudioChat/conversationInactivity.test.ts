import assert from "node:assert/strict";
import test from "node:test";
import {
  CONVERSATION_IDLE_MS as IDLE,
  TRANSCRIPTION_GRACE_MS as GRACE,
  createConversationInactivityMonitor,
} from "./conversationInactivity";

function setup() {
  let now = 0;
  let stops = 0;
  const scheduled = new Map<() => void, number>();
  const clock = {
    now: () => now,
    schedule(callback: () => void, delay: number) {
      scheduled.set(callback, now + delay);
      return () => { scheduled.delete(callback); };
    },
  };
  const advance = (ms: number) => {
    const target = now + ms;
    for (;;) {
      const next = [...scheduled].sort((a, b) => a[1] - b[1])[0];
      if (!next || next[1] > target) break;
      now = next[1];
      scheduled.delete(next[0]);
      next[0]();
    }
    now = target;
  };
  const create = () => createConversationInactivityMonitor(() => { stops++; }, clock);
  return { monitor: create(), create, advance, stops: () => stops, timers: () => scheduled.size };
}

test("allows a normal thinking pause and ends silence exactly once after two minutes", () => {
  const s = setup();
  s.advance(IDLE - 1);
  assert.equal(s.stops(), 0);
  s.advance(1);
  assert.equal(s.stops(), 1);
  assert.equal(s.timers(), 0);
  s.monitor.activity();
  s.advance(IDLE * 3);
  assert.equal(s.stops(), 1);
});

test("touch/keyboard activity and transcribed speech renew the answer window", () => {
  const s = setup();
  s.advance(IDLE - 1);
  s.monitor.activity();
  s.advance(IDLE - 1);
  s.monitor.transcript("Ich brauche noch einen Moment", true);
  s.advance(IDLE - 1);
  assert.equal(s.stops(), 0);
  s.advance(1);
  assert.equal(s.stops(), 1);
});

test("does not interrupt long user speech, including speech near the deadline", () => {
  const s = setup();
  s.advance(IDLE - 1);
  s.monitor.speechStarted();
  s.advance(IDLE * 3);
  assert.equal(s.stops(), 0);
  s.monitor.speechStopped();
  s.advance(GRACE - 1);
  assert.equal(s.stops(), 0);
  s.monitor.transcript("Das war meine Antwort", true);
  s.advance(IDLE - 1);
  assert.equal(s.stops(), 0);
  s.advance(1);
  assert.equal(s.stops(), 1);
});

test("waits for processing, tool execution and queued playback, then gives a full window", () => {
  const s = setup();
  s.advance(IDLE - 1);
  s.monitor.setAssistantBusy(true);
  s.advance(IDLE * 4);
  assert.equal(s.stops(), 0);
  s.monitor.setAssistantBusy(true);
  s.advance(IDLE);
  assert.equal(s.stops(), 0);
  s.monitor.setAssistantBusy(false);
  s.advance(IDLE - 1);
  assert.equal(s.stops(), 0);
  s.monitor.setAssistantBusy(false); // Meter/state updates must not renew it.
  s.advance(1);
  assert.equal(s.stops(), 1);
});

test("repeated VAD noise without text cannot keep extending the deadline", () => {
  const s = setup();
  for (let i = 0; i < 14; i++) {
    s.monitor.speechStarted();
    s.advance(100);
    s.monitor.speechStopped();
    s.advance(9_900);
  }
  assert.equal(s.stops(), 0);
  s.advance(IDLE + GRACE - 140_000);
  assert.equal(s.stops(), 1);
});

test("empty or failed transcription never counts as a reply", () => {
  const s = setup();
  s.advance(IDLE - 5_000);
  s.monitor.speechStarted();
  s.monitor.speechStopped();
  s.monitor.transcript("  ", true);
  s.advance(5_000);
  assert.equal(s.stops(), 1);
});

test("pending transcription gets bounded grace, valid late text renews the timer", () => {
  const s = setup();
  s.advance(IDLE - 1);
  s.monitor.speechStarted();
  s.monitor.speechStopped();
  s.advance(GRACE);
  assert.equal(s.stops(), 0);
  s.monitor.transcript("Ja", true);
  s.advance(IDLE - 1);
  assert.equal(s.stops(), 0);
  s.advance(1);
  assert.equal(s.stops(), 1);
});

test("disposal on stop, socket failure or unmount cancels the old session timer", () => {
  const s = setup();
  s.advance(IDLE - 1);
  s.monitor.dispose();
  assert.equal(s.timers(), 0);
  const next = s.create();
  s.monitor.setAssistantBusy(false);
  s.monitor.transcript("late old event", true);
  s.advance(IDLE - 1);
  assert.equal(s.stops(), 0);
  s.advance(1);
  assert.equal(s.stops(), 1);
  next.dispose();
  assert.equal(s.timers(), 0);
});
