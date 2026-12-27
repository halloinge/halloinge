import assert from "node:assert/strict";
import test from "node:test";
import { practiceMeter } from "./practiceMeter";

test("practice reports unavailable when microphone input is missing", () => {
  const states: (number | null)[] = [];
  practiceMeter({ getAudioTracks: () => [] } as unknown as MediaStream, value => states.push(value));
  assert.deepEqual(states, [null]);
});

test("practice releases its audio context when the media source fails", t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "AudioContext", original);
    else Reflect.deleteProperty(globalThis, "AudioContext");
  });
  let closed = false;
  class UnavailableInput {
    createMediaStreamSource() { throw new Error("microphone disconnected"); }
    async close() { closed = true; }
  }
  Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: UnavailableInput });
  const result: (number | null)[] = [];
  const stream = { getAudioTracks: () => [{ readyState: "live" }] } as unknown as MediaStream;
  practiceMeter(stream, level => result.push(level));
  assert.deepEqual(result, [null]);
  assert.equal(closed, true);
});
