import test from "node:test";
import assert from "node:assert/strict";
import {
  memoryGrowth,
  normalizeMemoryHistory,
  type MemorySample,
} from "./memoryHistory";
const mb = 1024 ** 2;
const series = (fn: (i: number) => number): MemorySample[] =>
  Array.from({ length: 37 }, (_, i) => ({
    at: 1_800_000_000_000 + i * 600_000,
    session: "test-session",
    shmUsed: fn(i) * mb,
    shmTotal: 4000 * mb,
    ramUsed: 1000 * mb,
    ramTotal: 8000 * mb,
    rss: fn(i) * mb,
    processes: 5,
  }));
test("sustained growth is a hint; a stable cache or isolated spike is not", () => {
  assert.equal(
    memoryGrowth(
      series((i) => 100 + i * 10),
      "shmUsed"
    )?.suspicious,
    true
  );
  assert.equal(
    memoryGrowth(
      series((i) => (i < 5 ? i * 10 : 100)),
      "shmUsed"
    )?.suspicious,
    false
  );
  assert.equal(
    memoryGrowth(
      series((i) => (i === 36 ? 500 : 100)),
      "rss"
    )?.suspicious,
    false
  );
});
test("restarts, data gaps and changed limits prevent a misleading trend", () => {
  for (const change of [
    (s: MemorySample) => {
      s.session = "new-session";
    },
    (s: MemorySample) => {
      s.at += 3600_000;
    },
    (s: MemorySample) => {
      s.shmTotal = 5000 * mb;
    },
  ]) {
    const values = series((i) => 100 + i * 10);
    change(values[36]);
    assert.equal(memoryGrowth(values, "shmUsed"), null);
  }
});
test("old devices, invalid measurements and extra native data are handled safely", () => {
  assert.equal(normalizeMemoryHistory(undefined), null);
  const sample = series(() => 0)[0];
  const result = normalizeMemoryHistory({
    version: 1,
    samples: [
      { ...sample, secret: "drop" },
      { ...sample, at: sample.at + 1, rss: -1 },
    ],
  });
  assert.equal(result?.samples.length, 1);
  assert.equal(result?.samples[0].shmUsed, 0);
  assert.equal("secret" in result!.samples[0], false);
});

test("graphics counters survive normalization; invalid pairs stay unavailable", () => {
  const sample = series(() => 0)[0];
  const normalize = (extra: object) => normalizeMemoryHistory({ version: 1, samples: [{ ...sample, ...extra }] })!.samples[0];
  assert.equal(normalize({ vramUsed: 0, vramTotal: mb }).vramUsed, 0);
  assert.equal(normalize({ cmaUsed: mb, cmaTotal: 2 * mb }).cmaTotal, 2 * mb);
  for (const vramUsed of [-1, Infinity, mb + 1, "0", undefined]) {
    assert.equal(normalize({ vramUsed, vramTotal: mb }).vramUsed, null);
  }
  assert.equal(normalize({}).vramTotal, undefined);
});
