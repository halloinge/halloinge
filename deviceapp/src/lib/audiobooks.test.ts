import test from "node:test";
import assert from "node:assert/strict";
import { audiobooks, bookPosition, BookPlayer, PREVIEW_SECONDS, SLEEP_MS } from "./audiobooks";

const book = { id: "084a87ce-30d3-4163-90e0-0338b19410d2", title: "Abend", cover: "c".repeat(24),
  chapters: ["a".repeat(24), "b".repeat(24)] };
const data = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => data.set(key, value),
} });

function setup(user = "patient", id = book.id) {
  const elements: HTMLAudioElement[] = [];
  const player = new BookPlayer({ ...book, id }, user, async chapter => {
    const audio = { currentTime: 0, duration: 250, readyState: 1, paused: true, src: "blob:" + chapter,
      async play() { this.paused = false; }, pause() { this.paused = true; } };
    elements.push(audio as unknown as HTMLAudioElement);
    return elements.at(-1)!;
  }, () => {});
  return { player, elements };
}

test("shelf rejects foreign URLs, duplicate chapters and stale or corrupt positions", () => {
  assert.ok(audiobooks.safeParse([book]).success);
  assert.equal(audiobooks.safeParse([{ ...book, cover: "https://example.test" }]).success, false);
  assert.equal(audiobooks.safeParse([{ ...book, chapters: [book.chapters[0], book.chapters[0]] }]).success, false);
  for (const raw of ["{", '{"seconds":25,"chapter":"absent"}', JSON.stringify({ seconds: -2, chapter: book.chapters[0] })]) {
    assert.equal(bookPosition(book, raw).seconds, 0);
  }
});

test("pause and card removal save per profile and book, sample leaves position untouched", async () => {
  data.clear();
  const { player, elements } = setup();
  await player.play();
  elements[0].currentTime = 87.6;
  player.stop();
  assert.ok(elements[0].paused);
  assert.equal(setup("other").player.state.position.seconds, 0);
  assert.equal(setup("patient", "other").player.state.position.seconds, 0);
  await player.play("sample");
  assert.equal(elements[1].currentTime, 0);
  elements[1].currentTime = PREVIEW_SECONDS;
  elements[1].ontimeupdate!(new Event("timeupdate"));
  assert.ok(elements[1].paused);
  const resumed = setup();
  await resumed.player.play();
  assert.equal(resumed.elements[0].currentTime, 87.6);
  await resumed.player.play("restart");
  assert.equal(resumed.elements[1].currentTime, 0);
  resumed.player.stop();
  assert.equal(setup().player.state.position.seconds, 0);
});

test("chapter playback advances and resets at the end of the last chapter", async () => {
  data.clear();
  const { player, elements } = setup();
  await player.play();
  elements[0].onended!(new Event("ended"));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(elements[1].src, "blob:" + book.chapters[1]);
  elements[1].onended!(new Event("ended"));
  assert.equal(player.state.status, "finished");
  assert.equal(setup().player.state.position.chapter, book.chapters[0]);
});

test("a pending load cannot restart playback after stop", async () => {
  const { player, elements } = setup();
  const pending = player.play();
  player.stop();
  await pending;
  assert.ok(elements[0].paused);
  assert.equal(player.state.status, "idle");
});

test("the sleep timer stops at 20 minutes and saves the position unless cancelled", async context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  data.clear();
  const { player, elements } = setup();
  await player.play();
  const cancel = player.sleepTimer(() => assert.fail("cancelled timer"));
  cancel();
  context.mock.timers.tick(SLEEP_MS);
  assert.equal(elements[0].paused, false);
  let expired = false;
  player.sleepTimer(() => { expired = true; });
  context.mock.timers.tick(1199999);
  assert.equal(expired, false);
  elements[0].currentTime = 44;
  context.mock.timers.tick(1);
  assert.equal(expired, true);
  assert.equal(elements[0].paused, true);
  assert.equal(setup().player.state.position.seconds, 44);
});
