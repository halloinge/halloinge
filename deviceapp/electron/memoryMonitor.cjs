const fs = require("node:fs/promises");
const os = require("node:os");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const { readGraphicsMemory } = require("./graphicsMemory.cjs");
const MINUTE = 60_000;
const RETENTION = 48 * 60 * MINUTE;

// Measure independently of renderer IPC. History is bounded even while offline.
function createMemoryMonitor({
  storagePath,
  metrics,
  platform = process.platform,
  files = fs,
  system = os,
  now = Date.now,
  interval = MINUTE,
}) {
  const session = randomUUID();
  let samples = [];
  let timer;
  let stopped = false;
  let pending;
  let lastPersisted = 0;
  let error = null;

  async function restore() {
    try {
      const stat = await files.stat(storagePath);
      if (stat.size > 2_000_000) return;
      const data = JSON.parse(await files.readFile(storagePath, "utf8"));
      if (Array.isArray(data))
        samples = data
          .filter(validSample)
          .filter((s) => s.at > now() - RETENTION && s.at <= now())
          .sort((a, b) => a.at - b.at)
          .slice(-2881);
    } catch {
      /* First run or damaged history: start a fresh bounded history. */
    }
  }

  async function collect() {
    const at = now();
    let shmUsed = null;
    let shmTotal = null;
    if (platform === "linux") {
      try {
        const stat = await files.statfs("/dev/shm");
        shmTotal = stat.blocks * stat.bsize;
        shmUsed = (stat.blocks - stat.bfree) * stat.bsize;
      } catch {
        /* Shared memory is unavailable on some platforms. */
      }
    }
    let ramTotal = system.totalmem();
    let available = null;
    if (platform === "linux") {
      try {
        const info = await files.readFile("/proc/meminfo", "utf8");
        const total = /^MemTotal:\s+(\d+)\s+kB/m.exec(info);
        const free = /^MemAvailable:\s+(\d+)\s+kB/m.exec(info);
        if (total) ramTotal = Number(total[1]) * 1024;
        if (free) available = Number(free[1]) * 1024;
      } catch {
        /* Do not present unknown Linux memory use as zero. */
      }
    } else available = system.freemem();
    let rss = null;
    let processes = null;
    try {
      const entries = metrics();
      if (entries.length) {
        processes = entries.length;
        if (
          entries.every((entry) =>
            Number.isFinite(entry.memory?.workingSetSize)
          )
        ) {
          // Electron reports KiB. Summed RSS can count shared pages repeatedly.
          rss = entries.reduce(
            (sum, entry) => sum + entry.memory.workingSetSize * 1024,
            0
          );
        }
      }
    } catch {
      /* Process metrics can be unavailable during shutdown. */
    }
    const sample = {
      at,
      session,
      shmUsed,
      shmTotal,
      ramUsed: available === null ? null : ramTotal - available,
      ramTotal,
      rss,
      processes,
      ...(platform === "linux" ? await readGraphicsMemory(files) : {}),
    };
    if (!validSample(sample)) throw new Error("Invalid memory sample");
    samples = [
      ...samples.filter((s) => s.at > at - RETENTION && s.at < at),
      sample,
    ].slice(-2881);
    error = null;
    if (at - lastPersisted >= 5 * MINUTE) {
      try {
        await files.mkdir(path.dirname(storagePath), { recursive: true });
        await files.writeFile(`${storagePath}.tmp`, JSON.stringify(samples), {
          mode: 0o600,
        });
        await files.rename(`${storagePath}.tmp`, storagePath);
        lastPersisted = at;
      } catch {
        error = "history-write-failed";
      }
    }
  }

  function sample() {
    if (!pending)
      pending = collect()
        .catch(() => {
          error = "sample-failed";
        })
        .finally(() => {
          pending = null;
        });
    return pending;
  }
  function schedule() {
    if (stopped) return;
    timer = setTimeout(async () => {
      await sample();
      schedule();
    }, interval);
    timer.unref?.();
  }
  async function start() {
    await restore();
    if (!stopped) {
      await sample();
      schedule();
    }
  }
  function get() {
    // Ten-minute snapshots keep the existing 128 KiB sync message budget intact.
    const buckets = new Map();
    for (const s of samples) buckets.set(Math.floor(s.at / (10 * MINUTE)), s);
    return {
      version: 1,
      intervalSeconds: interval / 1000,
      historyResolutionSeconds: 600,
      retentionHours: 48,
      error,
      samples: [...buckets.values()].slice(-289),
    };
  }
  return {
    start,
    sample,
    get,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

function validSample(s) {
  if (
    !s ||
    !Number.isSafeInteger(s.at) ||
    typeof s.session !== "string" ||
    !/^[-a-zA-Z0-9]{1,64}$/.test(s.session)
  )
    return false;
  for (const key of [
    "shmUsed",
    "shmTotal",
    "ramUsed",
    "ramTotal",
    "rss",
    "processes",
  ]) {
    if (s[key] !== null && (!Number.isSafeInteger(s[key]) || s[key] < 0))
      return false;
  }
  for (const prefix of ["vram", "cma"]) {
    const used = s[`${prefix}Used`];
    const total = s[`${prefix}Total`];
    if (used == null && total == null) continue;
    if (!Number.isSafeInteger(used) || !Number.isSafeInteger(total) ||
        total <= 0 || used < 0 || used > total) return false;
  }
  return (
    (s.shmUsed === null || (s.shmTotal > 0 && s.shmUsed <= s.shmTotal)) &&
    (s.ramUsed === null || (s.ramTotal > 0 && s.ramUsed <= s.ramTotal))
  );
}
module.exports = { createMemoryMonitor, validSample };
