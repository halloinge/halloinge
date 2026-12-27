export type DevicePerformanceDiagnostics = {
  sampledAt: string | null;
  source: "balena" | "native";
  cpuUsagePercent: number | null;
  cpuCores: number | null;
  cpuModel: string | null;
  cpuArchitecture: string | null;
  memoryTotalBytes: number | null;
  memoryAvailableBytes: number | null;
  diskTotalBytes: number | null;
  diskAvailableBytes: number | null;
  diskPath: string | null;
  temperatureCelsius: number | null;
  uptimeSeconds: number | null;
};

export function normalizePerformance(
  value: unknown
): DevicePerformanceDiagnostics | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (input.source !== "balena" && input.source !== "native") return null;
  const number = (key: string, max = Number.MAX_SAFE_INTEGER, min = 0) => {
    const item = input[key];
    return typeof item === "number" &&
      Number.isFinite(item) &&
      item >= min &&
      item <= max
      ? item
      : null;
  };
  const memoryTotalBytes = number(
    "memoryTotalBytes",
    Number.MAX_SAFE_INTEGER,
    1
  );
  const diskTotalBytes = number("diskTotalBytes", Number.MAX_SAFE_INTEGER, 1);
  return {
    source: input.source,
    sampledAt:
      typeof input.sampledAt === "string" &&
      Number.isFinite(Date.parse(input.sampledAt))
        ? input.sampledAt
        : null,
    cpuUsagePercent: number("cpuUsagePercent", 100),
    cpuCores: number("cpuCores", 4096, 1),
    cpuModel: typeof input.cpuModel === "string" ? input.cpuModel.trim().slice(0, 160) || null : null,
    cpuArchitecture: typeof input.cpuArchitecture === "string" ? input.cpuArchitecture.trim().slice(0, 32) || null : null,
    memoryTotalBytes,
    memoryAvailableBytes:
      memoryTotalBytes === null
        ? null
        : number("memoryAvailableBytes", memoryTotalBytes),
    diskTotalBytes,
    diskAvailableBytes:
      diskTotalBytes === null
        ? null
        : number("diskAvailableBytes", diskTotalBytes),
    diskPath:
      typeof input.diskPath === "string" ? input.diskPath.slice(0, 160) : null,
    temperatureCelsius: number("temperatureCelsius", 150, -50),
    uptimeSeconds: number("uptimeSeconds"),
  };
}
