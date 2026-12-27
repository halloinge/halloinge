const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createNativeSmsController } = require("./nativeSms.cjs");
const message = (n, text = "Dein Aktivierungscode: 123456") => ({ id: n.toString(16).padStart(64, "0"), sender: "PENNY MOBIL", text, receivedAt: new Date(n * 1000).toISOString(), truncated: false });
async function setup(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "omat-sms-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  return path.join(directory, "inbox.json");
}

test("receives, deduplicates, persists and retains SMS on modem failure and reboot", async t => {
  const storagePath = await setup(t);
  let time = 100_000;
  let fail = false;
  let calls = 0;
  const run = async () => { calls++; if (fail) throw new Error("private details"); return { stdout: JSON.stringify({ status: "available", messages: [message(1), message(1), message(2)] }) }; };
  const inbox = createNativeSmsController({ storagePath, platform: "linux", run, now: () => time });
  const [a, b] = await Promise.all([inbox.get(), inbox.get()]);
  assert.deepEqual(a, b); assert.equal(calls, 1);
  assert.deepEqual(a.messages.map(m => m.id), [message(2).id, message(1).id]);
  assert.equal((await fs.stat(storagePath)).mode & 0o777, 0o600);
  time += 20_000; fail = true;
  const failed = await inbox.get();
  assert.equal(failed.status, "error"); assert.deepEqual(failed.messages, a.messages);
  const restarted = createNativeSmsController({ storagePath, platform: "linux", run });
  assert.deepEqual((await restarted.get()).messages, a.messages);
});

test("bounds local retention and UTF-8 telemetry without exposing an empty newest message", async t => {
  const storagePath = await setup(t);
  const inbox = createNativeSmsController({ storagePath, platform: "linux", run: async () => ({ stdout: JSON.stringify({ status: "available", messages: Array.from({ length: 110 }, (_, i) => message(i, "漢".repeat(8192))) }) }) });
  assert.equal((await inbox.get()).messages.length, 100);
  const summary = await inbox.summary();
  assert.equal(summary.total, 100); assert.ok(summary.messages.length > 0);
  assert.equal(summary.messages[0].truncated, true);
  assert.ok(Buffer.byteLength(JSON.stringify(summary.messages)) < 24_100);
});

test("unsupported platforms never invoke host commands", async () => {
  const inbox = createNativeSmsController({ platform: "darwin", run: async () => assert.fail() });
  assert.equal((await inbox.get()).status, "unavailable");
});
