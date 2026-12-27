const fs = require("node:fs/promises");

// Dedicated VRAM counters are driver-dependent. Never substitute system RAM or
// /dev/shm for VRAM. CMA is exposed separately as a shared buffer pool.
async function readGraphicsMemory(files = fs) {
  const result = { vramUsed: null, vramTotal: null, cmaUsed: null, cmaTotal: null };
  try {
    const cards = (await files.readdir("/sys/class/drm")).filter((name) => /^card\d+$/.test(name));
    let used = 0;
    let total = 0;
    for (const card of cards) {
      const base = `/sys/class/drm/${card}/device`;
      // A partial aggregate would misrepresent total GPU usage.
      const values = await Promise.all([
        files.readFile(`${base}/mem_info_vram_used`, "utf8"),
        files.readFile(`${base}/mem_info_vram_total`, "utf8"),
      ]);
      if (!values.every((value) => /^\d+$/.test(value.trim()))) throw Error("Invalid VRAM counters");
      const [cardUsed, cardTotal] = values.map(Number);
      if (!validPair(cardUsed, cardTotal)) throw Error("Invalid VRAM counters");
      used += cardUsed;
      total += cardTotal;
    }
    if (validPair(used, total)) {
      result.vramUsed = used;
      result.vramTotal = total;
    }
  } catch {
    // Unsupported drivers or unavailable sysfs: leave VRAM unknown.
  }
  try {
    const info = await files.readFile("/proc/meminfo", "utf8");
    const total = /^CmaTotal:\s+(\d+)\s+kB$/m.exec(info);
    const free = /^CmaFree:\s+(\d+)\s+kB$/m.exec(info);
    if (total && free) {
      const totalBytes = Number(total[1]) * 1024;
      const usedBytes = totalBytes - Number(free[1]) * 1024;
      if (validPair(usedBytes, totalBytes)) {
        result.cmaUsed = usedBytes;
        result.cmaTotal = totalBytes;
      }
    }
  } catch {
    // CMA is not available on every kernel/platform.
  }
  return result;
}

function validPair(used, total) {
  return Number.isSafeInteger(used) && Number.isSafeInteger(total) && total > 0 && used >= 0 && used <= total;
}
module.exports = { readGraphicsMemory };
