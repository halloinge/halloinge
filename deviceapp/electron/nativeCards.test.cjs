const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");
const { EventEmitter } = require("node:events");
const { createCardReader } = require("./nativeCards.cjs");

test("requires a clear reader at boot, emits once and releases on removal or reader loss", () => {
  const events = [];
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), kill() {} });
  const reader = createCardReader(event => events.push(event), () => child);
  const poll = value => child.stdout.write(value + "\n" + value + "\n");
  try {
    reader.start();
    poll("11223344");
    poll("-");
    poll("11223344");
    child.stdout.write("-\n");
    poll("11223344");
    assert.deepEqual(events, ["11223344"]);
    poll("-");
    poll("AABBCCDDEEFF00");
    poll("?");
    poll("AABBCCDDEEFF00");
    assert.deepEqual(events, ["11223344", null, "AABBCCDDEEFF00", null]);
    poll("-");
    poll("http://invalid");
    poll("-");
    poll("11223344");
    child.emit("close");
    poll("-");
    poll("11223344");
    assert.deepEqual(events, ["11223344", null, "AABBCCDDEEFF00", null, "11223344", null]);
  } finally { reader.stop(); }
});
