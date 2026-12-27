import assert from "node:assert/strict";
import test from "node:test";
import { createOutbox } from "./pendingChanges";

const heart = { kind: "heart", id: "a".repeat(24) } as const;
const meeting = { kind: "meeting", id: crypto.randomUUID(), startAt: new Date(Date.now() + 3600000).toISOString() } as const;

function setup() {
  let raw = "";
  const storage = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
  const state = { binding: "paired-a" as string | null, now: Date.now(), code: 503, sent: [] as boolean[] };
  const open = () => createOutbox(storage, () => state.binding, async change => {
    state.sent.push(change.value);
    if (!state.code) throw new Error("offline");
    return state.code;
  }, () => {}, () => state.now);
  return { state, open };
}

test("offline undo replaces the queued heart and survives reopening", async () => {
  const { state, open } = setup();
  const box = open();
  state.code = 0;
  assert.equal(await box.submit(heart, true), "queued");
  assert.equal(await box.submit(heart, false), "queued");
  const restored = open();
  assert.equal(restored.value(heart), false);
  state.code = 204;
  await restored.flush();
  await restored.flush();
  assert.equal(restored.value(heart), undefined);
  assert.deepEqual(state.sent, [true, false, false]);
});

test("retries meeting by occurrence, not by series, after throttling", async () => {
  const { state, open } = setup();
  const box = open();
  state.code = 429;
  const next = { ...meeting, startAt: new Date(state.now + 604800000).toISOString() };
  await box.submit(meeting, true);
  await box.submit(next, false);
  assert.equal(box.value(meeting), true);
  assert.equal(box.value(next), false);
  const original = [{ ...meeting, meetingCancelled: false }, { ...next, meetingCancelled: true }];
  assert.deepEqual(box.withMeetingChanges(original).map(item => item.meetingCancelled), [true, false]);
  assert.deepEqual(original.map(item => item.meetingCancelled), [false, true]);
  state.code = 204;
  assert.equal(await box.flush(), true);
  assert.equal(await box.flush(), false);
  assert.deepEqual(state.sent, [true, false, true, false]);
});

test("no replay outside the pairing, after expiry or after rejection", async () => {
  const { state, open } = setup();
  const box = open();
  await box.submit(heart, true);
  for (const binding of [null, "paired-b"]) {
    state.binding = binding;
    assert.equal(box.value(heart), undefined);
    await box.flush();
  }
  state.binding = "paired-a";
  state.now += 86400001;
  await box.flush();
  assert.deepEqual(state.sent, [true]);
  const results: boolean[] = [];
  box.subscribe((_, saved) => results.push(saved));
  state.code = 403;
  assert.equal(await box.submit(heart, false), "failed");
  await box.flush();
  assert.deepEqual(state.sent, [true, false]);
  assert.deepEqual(results, [false]);
});

test("a stale success cannot delete a newer decision", async () => {
  const { state, open } = setup();
  const box = open();
  state.code = 204;
  const first = box.submit(heart, true);
  await Promise.resolve();
  state.code = 503;
  const newer = box.submit(heart, false);
  await first;
  assert.equal(await newer, "queued");
  assert.equal(box.value(heart), false);
});
