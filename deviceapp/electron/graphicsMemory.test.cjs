const test = require("node:test");
const assert = require("node:assert/strict");
const { readGraphicsMemory } = require("./graphicsMemory.cjs");
const missing = async () => { throw Error("unavailable"); };

test("aggregates VRAM across cards and converts CMA KiB to bytes", async () => {
  const result = await readGraphicsMemory({
    readdir: async () => ["card0", "card1", "card0-HDMI-A-1", "renderD128"],
    readFile: async (file) => file === "/proc/meminfo"
      ? "CmaTotal: 4096 kB\nCmaFree: 1024 kB\n"
      : file.endsWith("_used") ? "1024\n" : "4096\n",
  });
  assert.deepEqual(result, { vramUsed: 2048, vramTotal: 8192, cmaUsed: 3072 * 1024, cmaTotal: 4096 * 1024 });
});
test("Pi-style shared memory is not reported as dedicated VRAM", async () => {
  const result = await readGraphicsMemory({
    readdir: async () => ["card0"],
    readFile: async (file) => {
      if (file !== "/proc/meminfo") return missing();
      return "CmaTotal: 4096 kB\nCmaFree: 4096 kB\n";
    },
  });
  assert.deepEqual(result, { vramUsed: null, vramTotal: null, cmaUsed: 0, cmaTotal: 4096 * 1024 });
});
test("missing, invalid and partial counters remain unavailable", async () => {
  for (const readFile of [missing, async () => "", async (file) => file.endsWith("_used") ? "8192" : "4096", async (file) => {
    if (file.includes("card1")) return missing();
    return file.endsWith("_used") ? "0" : "4096";
  }]) {
    const result = await readGraphicsMemory({ readdir: async () => ["card0", "card1"], readFile });
    assert.deepEqual(result, { vramUsed: null, vramTotal: null, cmaUsed: null, cmaTotal: null });
  }
});
