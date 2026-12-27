export type MemorySample = {
  at: number;
  session: string;
  shmUsed: number | null;
  shmTotal: number | null;
  ramUsed: number | null;
  ramTotal: number | null;
  rss: number | null;
  processes: number | null;
  vramUsed?: number | null;
  vramTotal?: number | null;
  cmaUsed?: number | null;
  cmaTotal?: number | null;
};
export type MemoryHistory = {
  version: 1;
  error: string | null;
  samples: MemorySample[];
};

export function normalizeMemoryHistory(value: unknown): MemoryHistory | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.version !== 1 || !Array.isArray(input.samples)) return null;
  const samples: MemorySample[] = [];
  for (const item of input.samples.slice(-289)) {
    if (!item || typeof item !== "object") continue;
    const s = item as MemorySample;
    if (
      !Number.isSafeInteger(s.at) ||
      !Number.isFinite(new Date(s.at).getTime()) ||
      s.at <= 0 ||
      typeof s.session !== "string" ||
      !/^[-a-zA-Z0-9]{1,64}$/.test(s.session)
    )
      continue;
    const keys = [
      "shmUsed",
      "shmTotal",
      "ramUsed",
      "ramTotal",
      "rss",
      "processes",
    ] as const;
    if (
      keys.some(
        (key) =>
          s[key] !== null &&
          (!Number.isSafeInteger(s[key]) || (s[key] as number) < 0)
      )
    )
      continue;
    if (s.shmUsed !== null && (!(s.shmTotal! > 0) || s.shmUsed > s.shmTotal!))
      continue;
    if (s.ramUsed !== null && (!(s.ramTotal! > 0) || s.ramUsed > s.ramTotal!))
      continue;
    // Explicit allowlist: never relay extra native fields.
    samples.push({
      at: s.at,
      session: s.session,
      shmUsed: s.shmUsed,
      shmTotal: s.shmTotal,
      ramUsed: s.ramUsed,
      ramTotal: s.ramTotal,
      rss: s.rss,
      processes: s.processes,
      ...graphicsMemory(s),
    });
  }
  samples.sort((a, b) => a.at - b.at);
  return {
    version: 1,
    error:
      input.error === "history-write-failed" || input.error === "sample-failed"
        ? input.error
        : null,
    samples: samples.filter((s, i) => i === 0 || s.at > samples[i - 1].at),
  };
}

// A conservative growth hint, not proof of a leak. Never compare across restarts,
// long collection gaps, or changed memory limits.
export function memoryGrowth(samples: MemorySample[], key: "shmUsed" | "rss") {
  const last = samples.at(-1);
  if (!last) return null;
  const recent: MemorySample[] = [];
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i];
    if (
      s.session !== last.session ||
      s.shmTotal !== last.shmTotal ||
      s.ramTotal !== last.ramTotal ||
      s[key] === null ||
      last.at - s.at > 6 * 3600_000 ||
      (recent.length > 0 && recent[0].at - s.at > 20 * 60_000)
    )
      break;
    recent.unshift(s);
  }
  if (recent.length < 12) return null;
  const hours = (last.at - recent[0].at) / 3600_000;
  if (hours < 2) return null;
  const width = Math.max(3, Math.floor(recent.length / 4));
  const mean = (items: MemorySample[]) =>
    items.reduce((sum, s) => sum + s[key]!, 0) / items.length;
  const increase = mean(recent.slice(-width)) - mean(recent.slice(0, width));
  const growingSteps = recent
    .slice(1)
    .filter((s, i) => s[key]! > recent[i][key]!).length;
  return {
    hours,
    increase,
    suspicious:
      increase > 64 * 1024 ** 2 && growingSteps / (recent.length - 1) >= 0.7,
  };
}

// Optional counters keep older device histories compatible. Reject malformed
// pairs without discarding otherwise valid RAM/process measurements.
function graphicsMemory(s: MemorySample): Partial<MemorySample> {
  const result: Partial<MemorySample> = {};
  for (const prefix of ["vram", "cma"] as const) {
    const usedKey = `${prefix}Used` as const;
    const totalKey = `${prefix}Total` as const;
    if (s[usedKey] === undefined && s[totalKey] === undefined) continue;
    const used = s[usedKey];
    const total = s[totalKey];
    const valid = Number.isSafeInteger(used) && Number.isSafeInteger(total) &&
      total! > 0 && used! >= 0 && used! <= total!;
    result[usedKey] = valid ? used : null;
    result[totalKey] = valid ? total : null;
  }
  return result;
}
