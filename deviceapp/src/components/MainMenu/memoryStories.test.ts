import { test } from "node:test";
import assert from "node:assert/strict";
import { storyDetail, storyRequest, visibleMemories } from "./memoryStories";

const id = "a".repeat(24);
test("keeps local media and normalized positions, rejects remote requests", async () => {
  const valid = { photo: "data:image/jpeg;base64,/9j/AA==", title: "Daheim", x: 0, y: 1, voice: "data:audio/webm;base64,QQ==" };
  assert.deepEqual(storyDetail(valid), valid);
  for (const bad of [{ x: 1.01 }, { y: NaN }, { photo: "https://example.com" }, { map: "blob:any" }, { voice: "data:text/html;base64,test" }]) {
    assert.throws(() => storyDetail({ ...valid, ...bad }));
  }
  await assert.rejects(storyRequest(new AbortController().signal, "../mailbox"), /Invalid story ID/);
});
test("rejects malformed or unavailable entries", () => {
  assert.deepEqual(visibleMemories({ results: [{ id, title: "Haus" }, { id: "../x", title: "Ort" }, null] }), [{ id, title: "Haus" }]);
  assert.deepEqual(visibleMemories(null), []);
});
