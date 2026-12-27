import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { GuideNarrator, type NarrationState } from "./GuideNarrator";

function setup(t: TestContext) {
  const states: NarrationState[] = [];
  const revoked: string[] = [];
  const instances: FakeAudio[] = [];
  class FakeAudio {
    volume = 1;
    paused = false;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(public src: string) { instances.push(this); }
    async play() {}
    pause() { this.paused = true; }
    removeAttribute() { this.src = ""; }
    load() {}
  }
  const originalAudio = Object.getOwnPropertyDescriptor(globalThis, "Audio");
  Object.defineProperty(globalThis, "Audio", { configurable: true, writable: true, value: FakeAudio });
  t.after(() => {
    if (originalAudio) Object.defineProperty(globalThis, "Audio", originalAudio);
    else Reflect.deleteProperty(globalThis, "Audio");
  });
  t.mock.method(URL, "createObjectURL", () => "blob:guide");
  t.mock.method(URL, "revokeObjectURL", (url: string) => revoked.push(url));
  return { narrator: new GuideNarrator(state => states.push(state)), states, revoked, instances };
}

test("page changes and stopping release audio and respect app volume", async t => {
  const { narrator, states, revoked, instances } = setup(t);
  t.mock.method(globalThis, "fetch", async () => new Response(new Blob(["audio"])));
  narrator.setVolume(35);
  await narrator.speak("welcome");
  assert.equal(instances[0].volume, 0.35);
  assert.equal(states.at(-1), "playing");
  await narrator.speak("navigation");
  assert.equal(instances[0].paused, true);
  assert.equal(instances[0].src, "");
  narrator.stop();
  narrator.stop();
  assert.equal(instances[1].paused, true);
  assert.equal(revoked.length, 2);
});

test("late responses cannot start playback after leaving the guide", async t => {
  const { narrator, instances, states } = setup(t);
  let resolve!: (response: Response) => void;
  t.mock.method(globalThis, "fetch", () => new Promise<Response>(done => { resolve = done; }));
  const pending = narrator.speak("welcome");
  narrator.stop();
  resolve(new Response(new Blob(["audio"])));
  await pending;
  assert.equal(instances.length, 0);
  assert.equal(states.at(-1), "idle");
});

test("a failed request is visible and replay can recover", async t => {
  const { narrator, states } = setup(t);
  let failing = true;
  t.mock.method(globalThis, "fetch", async () => new Response("audio", { status: failing ? 503 : 200 }));
  await narrator.speak("welcome");
  assert.equal(states.at(-1), "error");
  failing = false;
  await narrator.speak("welcome");
  assert.equal(states.at(-1), "playing");
  narrator.stop();
});
