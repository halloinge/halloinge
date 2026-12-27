const test = require("node:test");
const assert = require("node:assert/strict");
const { createMemoryMonitor } = require("./memoryMonitor.cjs");
function fixture(overrides = {}) {
  let time = 1_800_000_000_000;
  let saved;
  const files = {
    stat: async () => {
      throw new Error("missing");
    },
    statfs: async () => ({ blocks: 1024, bfree: 256, bsize: 4096 }),
    readFile: async () => "MemTotal: 8192 kB\nMemAvailable: 4096 kB\n",
    mkdir: async () => {},
    writeFile: async (_p, data) => {
      saved = JSON.parse(data);
    },
    rename: async () => {},
    ...overrides,
  };
  const monitor = createMemoryMonitor({
    storagePath: "/history/memory.json",
    platform: "linux",
    files,
    metrics: () => [
      { memory: { workingSetSize: 100 } },
      { memory: { workingSetSize: 200 } },
    ],
    system: { totalmem: () => 8 * 1024 ** 2 },
    now: () => time,
  });
  return {
    monitor,
    advance: (minutes) => {
      time += minutes * 60_000;
    },
    saved: () => saved,
  };
}
test("measures actual tmpfs usage, MemAvailable and Electron KiB without renderer IPC", async () => {
  const f = fixture();
  await f.monitor.sample();
  const s = f.monitor.get().samples[0];
  assert.equal(s.shmUsed, 3 * 1024 ** 2);
  assert.equal(s.ramUsed, 4 * 1024 ** 2);
  assert.equal(s.rss, 300 * 1024);
  assert.equal(s.processes, 2);
  assert.equal(f.saved().length, 1);
});
test("48-hour retention, bounded wire payload, and preservation of newest measurement", async () => {
  const f = fixture();
  for (let i = 0; i < 3000; i++) {
    await f.monitor.sample();
    f.advance(1);
  }
  const data = f.monitor.get();
  assert.ok(data.samples.length <= 289);
  assert.ok(data.samples.at(-1).at - data.samples[0].at <= 48 * 3600_000);
  assert.ok(Buffer.byteLength(JSON.stringify(data)) < 96 * 1024);
  assert.ok(f.saved().length <= 2881);
});
test("missing measurements remain null and disk failures do not stop sampling", async () => {
  const f = fixture({
    statfs: async () => {
      throw Error();
    },
    readFile: async () => {
      throw Error();
    },
    writeFile: async () => {
      throw Error();
    },
  });
  await f.monitor.sample();
  f.advance(10);
  await f.monitor.sample();
  assert.equal(f.monitor.get().samples.length, 2);
  assert.equal(f.monitor.get().samples[0].shmUsed, null);
  assert.equal(f.monitor.get().samples[0].ramUsed, null);
  assert.equal(f.monitor.get().error, "history-write-failed");
});
test("restores bounded history and starts a new session after Electron restarts", async () => {
  const f = fixture();
  await f.monitor.sample();
  const previous = f.saved();
  const next = fixture({
    stat: async () => ({ size: 500 }),
    readFile: async (p) =>
      p === "/history/memory.json"
        ? JSON.stringify(previous)
        : "MemTotal: 8192 kB\nMemAvailable: 4096 kB\n",
  });
  next.advance(10);
  await next.monitor.start();
  next.monitor.stop();
  assert.equal(next.monitor.get().samples.length, 2);
  assert.notEqual(
    next.monitor.get().samples[0].session,
    next.monitor.get().samples[1].session
  );
});
