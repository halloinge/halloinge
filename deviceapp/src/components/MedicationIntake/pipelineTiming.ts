import type { DetectionLogEntry } from "../AiScanner/VideoScanner/DetectionLiveLog";

// All durations use a monotonic clock. Server values are subsets of the request
// duration, not additional time to add to it.
export async function measurePipelineStep<T>(
  stage: string,
  operation: () => Promise<T>,
  log: (
    stage: string,
    message: string,
    level: "info" | "error",
    details: DetectionLogEntry["details"]
  ) => void,
  metadata: Record<string, string | number> = {},
  now = () => performance.now()
): Promise<T> {
  const started = now();
  let success = false;
  let result: T | undefined;
  try {
    result = await operation();
    success = true;
    return result;
  } finally {
    const details: NonNullable<DetectionLogEntry["details"]> = {
      ...metadata,
      timingStage: stage,
      durationMs: Math.max(0, now() - started),
      success,
    };
    const timing = (result as { timing?: Record<string, unknown> } | undefined)
      ?.timing;
    for (const key of [
      "serverMs",
      "upstreamMs",
      "inferenceMs",
      "preprocessMs",
      "postprocessMs",
      "decodeMs",
      "providerMs",
      "measuredFrames",
      "failedFrames",
    ]) {
      const value = timing?.[key];
      if (typeof value === "number" && Number.isFinite(value) && value >= 0)
        details[key] = value;
    }
    log(
      "Laufzeit",
      `${stage}: ${(Number(details.durationMs) / 1000).toFixed(3)} s${
        success ? "" : " (fehlgeschlagen)"
      }`,
      success ? "info" : "error",
      details
    );
  }
}
