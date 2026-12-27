import assert from "node:assert/strict";
import test from "node:test";
import { MovementCoachAudio } from "./movementCoachAudio";

class FakeParameter {
  value = 0;
  setValueAtTime(value: number) { this.value = value; }
  linearRampToValueAtTime(value: number) { this.value = value; }
  exponentialRampToValueAtTime(value: number) { this.value = value; }
  setTargetAtTime(value: number) { this.value = value; }
}

class FakeNode {
  connect() {}
  disconnect() {}
}

class FakeOscillator extends FakeNode {
  frequency = new FakeParameter();
  type = "sine";
  stopped = false;
  onended: (() => void) | null = null;
  start() {}
  stop(at?: number) {
    if (at === undefined) {
      this.stopped = true;
      this.onended?.();
    }
  }
}

class FakeAudioContext {
  currentTime = 0;
  state = "running";
  destination = new FakeNode();
  sources: FakeOscillator[] = [];
  gains: Array<FakeNode & { gain: FakeParameter }> = [];
  createGain() {
    const node = Object.assign(new FakeNode(), { gain: new FakeParameter() });
    this.gains.push(node);
    return node;
  }
  createOscillator() {
    const node = new FakeOscillator();
    this.sources.push(node);
    return node;
  }
  async resume() { this.state = "running"; }
  async close() { this.state = "closed"; }
}

test("beat, speech ducking, live mute and cleanup share one audio context", (t) => {
  const context = new FakeAudioContext();
  t.mock.timers.enable({ apis: ["setInterval"] });
  const original = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
  Object.defineProperty(globalThis, "AudioContext", {
    configurable: true,
    value: class { constructor() { return context; } },
  });
  const audio = new MovementCoachAudio();
  t.after(() => {
    audio.dispose();
    if (original) Object.defineProperty(globalThis, "AudioContext", original);
    else Reflect.deleteProperty(globalThis, "AudioContext");
  });

  audio.unlock();
  audio.setRunning(true);
  assert.equal(context.sources.length, 1);
  audio.setRunning(true);
  assert.equal(context.sources.length, 1, "no duplicate beat scheduler");
  audio.setSpeaking(true);
  t.mock.timers.tick(40);
  assert.equal(context.gains[0].gain.value, 0.035);
  audio.setSpeaking(false);
  t.mock.timers.tick(40);
  assert.equal(context.gains[0].gain.value, 0.14);

  audio.configure({ backgroundBeatEnabled: false, successSoundEnabled: true });
  assert.ok(context.sources[0].stopped, "disabling the beat stops scheduled notes");
  context.currentTime = 2;
  t.mock.timers.tick(1000);
  assert.equal(context.sources.length, 1);
  audio.success(false);
  assert.equal(context.sources.length, 4, "success works with the beat disabled");
  audio.configure({ backgroundBeatEnabled: false, successSoundEnabled: false });
  assert.ok(context.sources.every((source) => source.stopped));
  audio.success(false);
  assert.equal(context.sources.length, 4, "muted success creates no notes");

  audio.configure({ backgroundBeatEnabled: true, successSoundEnabled: true });
  audio.success(true);
  const count = context.sources.length;
  audio.setRunning(false);
  assert.ok(context.sources.slice(-4).every((source) => !source.stopped),
    "completion stops the beat while allowing the final chime to finish");
  audio.stop();
  assert.ok(context.sources.every((source) => source.stopped));
  context.currentTime = 5;
  t.mock.timers.tick(2000);
  assert.equal(context.sources.length, count, "pause/exit leave no scheduled beat");
  audio.dispose();
  assert.equal(context.state, "closed");
});
