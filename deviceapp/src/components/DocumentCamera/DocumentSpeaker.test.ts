import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { DocumentSpeaker, type DocumentSpeechState } from "./DocumentSpeaker";

function setup(t: TestContext) {
  const states: DocumentSpeechState[] = [];
  const pages: number[] = [];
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
  const original = Object.getOwnPropertyDescriptor(globalThis, "Audio");
  Object.defineProperty(globalThis, "Audio", { configurable: true, value: FakeAudio });
  t.after(() => { if (original) Object.defineProperty(globalThis, "Audio", original);
    else Reflect.deleteProperty(globalThis, "Audio"); });
  t.mock.method(URL, "createObjectURL", () => "blob:document");
  t.mock.method(URL, "revokeObjectURL", (url: string) => revoked.push(url));
  const speaker = new DocumentSpeaker(state => states.push(state), page => pages.push(page));
  return { speaker, states, pages, revoked, instances };
}
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

test("plays from selected page without a system voice and updates volume", async t => {
  const { speaker, states, pages, instances, revoked } = setup(t);
  const inputs: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string | URL | Request, init?: RequestInit) => {
    inputs.push(JSON.parse(String(init?.body)).text);
    return new Response("audio");
  });
  speaker.setVolume(35);
  const playing = speaker.speak(["Skipped", "First", "Second"], 1);
  await tick();
  assert.equal(states.at(-1), "playing");
  assert.equal(instances[0].volume, 0.35);
  speaker.setVolume(70);
  assert.equal(instances[0].volume, 0.7);
  instances[0].onended?.();
  await tick();
  instances[1].onended?.();
  await playing;
  assert.deepEqual(inputs, ["First", "Second"]);
  assert.deepEqual(pages, [1, 2]);
  assert.equal(states.at(-1), "idle");
  assert.equal(revoked.length, 2);
});

test("stop cancels pending audio and ignores late responses", async t => {
  const { speaker, instances, states } = setup(t);
  let resolve!: (response: Response) => void;
  t.mock.method(globalThis, "fetch", () => new Promise<Response>(done => { resolve = done; }));
  const pending = speaker.speak(["First"], 0);
  speaker.stop();
  resolve(new Response("audio"));
  await pending;
  assert.equal(instances.length, 0);
  assert.equal(states.at(-1), "idle");
});

test("stopping playback prevents subsequent pages and stale failures", async t => {
  const { speaker, instances, states, revoked } = setup(t);
  t.mock.method(globalThis, "fetch", async () => new Response("audio"));
  const pending = speaker.speak(["First", "Second"], 0);
  await tick();
  const staleError = instances[0].onerror;
  speaker.stop();
  staleError?.();
  await pending;
  assert.equal(instances.length, 1);
  assert.equal(instances[0].paused, true);
  assert.equal(revoked.length, 1);
  assert.equal(states.at(-1), "idle");
});

test("failed speech can be retried and oversized pages are read completely", async t => {
  const { speaker, instances, states } = setup(t);
  let failing = true;
  const inputs: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string | URL | Request, init?: RequestInit) => {
    const text = JSON.parse(String(init?.body)).text;
    if (!failing) inputs.push(text);
    return new Response("audio", { status: failing ? 503 : 200 });
  });
  await speaker.speak(["Failed"], 0);
  assert.equal(states.at(-1), "error");
  failing = false;
  const text = "Langer Text mit Umlauten äöü. ".repeat(100);
  const pending = speaker.speak([text], 0);
  let index = 0;
  while (states.at(-1) !== "idle") {
    await tick();
    instances[index++]?.onended?.();
  }
  await pending;
  assert.equal(inputs.join(""), text);
  assert.ok(inputs.every(value => value.length <= 1200));
});
