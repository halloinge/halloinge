import test from "node:test";
import assert from "node:assert/strict";
import { parseBookmark, readBookmark, rememberEpisode } from "./episodeBookmark";

test("the published episode can change without losing the unfinished episode", () => {
  const values = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } });
  try {
    rememberEpisode("anna/show", "abcdefghijk", 123.5, 600);
    rememberEpisode("anna/show", "abcdefghijl", 0, 120);
    assert.deepEqual(readBookmark("anna/show"), { videoId: "abcdefghijk", seconds: 123 });
    assert.equal(readBookmark("paul/show"), null);
    rememberEpisode("anna/show", "abcdefghijl", 18.5, 120);
    assert.deepEqual(readBookmark("anna/show"), { videoId: "abcdefghijl", seconds: 18 });
    assert.deepEqual(readBookmark("anna/show", "abcdefghijk"), { videoId: "abcdefghijk", seconds: 123 });
    rememberEpisode("anna/show", "abcdefghijl", 120, 120);
    assert.deepEqual(readBookmark("anna/show"), { videoId: "abcdefghijk", seconds: 123 });
    rememberEpisode("anna/show", "abcdefghijk", 600, 600);
    assert.equal(readBookmark("anna/show"), null);
    assert.equal(parseBookmark('{"videoId":"../","seconds":5}'), null);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("episode lookup accepts previous bookmarks and skips invalid persisted entries", () => {
  const valid = { videoId: "abcdefghijk", seconds: 45 };
  assert.deepEqual(parseBookmark(JSON.stringify(valid), valid.videoId), valid);
  assert.deepEqual(parseBookmark(JSON.stringify([null, { ...valid, seconds: -5 }, valid])), valid);
  assert.equal(parseBookmark(JSON.stringify([valid]), "abcdefghijl"), null);
  assert.equal(parseBookmark("broken"), null);
});
