import assert from "node:assert/strict";
import test from "node:test";
import { usagePrefix } from "./assistantDays";
import { owner, usageAccess, viewer } from "./usageAccess";

function setup() {
  const map = new Map<string, string>();
  let time = 0;
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
  return { map, open: (id = "p") => usageAccess(id, storage, () => time), wait: () => { time += 61000; } };
}

test("individual PINs, contact removal, isolation and deletion", async () => {
  const { open, map } = setup();
  const access = open();
  assert.equal(access.active(), false);
  assert.equal(await access.enable("012345"), true);
  assert.equal(await access.grant(viewer("a"), "012345"), false);
  assert.equal(await access.grant(viewer("a"), "123456"), true);
  assert.equal(await open().verify(viewer("a"), "123456"), true);
  assert.equal(await open().verify(owner, "123456"), false);
  assert.equal(await open("q").verify(owner, "012345"), false);
  assert.equal([...map.values()].join("").includes('"123456"'), false);
  access.keep([]);
  assert.deepEqual(access.grants(), [owner]);
  assert.equal(await access.verify(viewer("a"), "123456"), false);
  access.erase();
  assert.equal(map.size, 0);
});

test("old statistics cannot be claimed, failed attempts persist over reopen", async () => {
  const { open, map, wait } = setup();
  map.set(usagePrefix + "p", "{}");
  assert.equal(await open().enable("123456"), false);
  open().erase();
  await open().enable("012345");
  for (let i = 0; i < 5; i++) assert.equal(await open().verify(owner, "123456"), false);
  assert.equal(await open().verify(owner, "012345"), false);
  wait();
  assert.equal(await open().verify(owner, "012345"), true);
});
