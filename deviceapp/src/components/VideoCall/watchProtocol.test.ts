import assert from "node:assert/strict";
import test from "node:test";
import { readWatchCommand } from "./watchProtocol";

test("built-in exercises use only local, known video IDs", () => {
  for (const id of ["exercise-open", "exercise-wave", "exercise-tap"]) {
    assert.deepEqual(readWatchCommand(JSON.stringify({ type: "watch.open", id, url: "https://example.com" })), { type: "watch.open", id });
  }
  for (const id of ["exercise-unknown", "exercise-../tap", "exercise-open?url=https://example.com"]) {
    assert.equal(readWatchCommand(JSON.stringify({ type: "watch.open", id })), null);
  }
});

test("call playback validates mailbox IDs, finite times and explicit state", () => {
  const valid = { type: "watch.sync", id: "a".repeat(24), seconds: 4.5, playing: true };
  const parse = (message: object) => readWatchCommand(JSON.stringify(message));
  assert.deepEqual(parse(valid), valid);
  assert.deepEqual(parse({ ...valid, type: "watch.open", url: "https://example.org" }), { type: "watch.open", id: valid.id });
  for (const change of [{ seconds: -1 }, { playing: 1 }, { seconds: null }, { id: "../test" }, {type: "other"}]) {
    assert.equal(parse({ ...valid, ...change }), null);
  }
  assert.equal(readWatchCommand("companion-screen.on"), null);
  assert.equal(readWatchCommand("x".repeat(300)), null);
});
