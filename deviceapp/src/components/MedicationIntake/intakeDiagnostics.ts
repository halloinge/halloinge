import type { IntakeFrameScore } from "../AiScanner/VideoScanner/videoScan.intakeFrames";
import type { DetectionLogEntry } from "../AiScanner/VideoScanner/DetectionLiveLog";

type Value = string | number | boolean | null;
export type IntakeDiagnostics = {
  runId: string;
  completedAt: string;
  processingDurationMs: number;
  algorithm: Record<string, Value>;
  result: Record<string, Value | string[]>;
  logs: DetectionLogEntry[];
  frames: Array<{
    frameIndex: number;
    capturedAt: string;
    detectionCount: number | null;
    error: string | null;
    selectedForEvidence: boolean;
    score: IntakeFrameScore | null;
  }>;
};

// Keep the complete frame scores and pipeline log, without copying camera footage
// or arbitrary provider response fields into the intake record.
export function buildIntakeDiagnostics(input: {
  runId: string;
  startedAt: number;
  processingDurationMs?: number;
  timestamps: string[];
  algorithm: Record<string, Value>;
  result: Record<string, unknown> | null;
  logs: DetectionLogEntry[];
  analysis: Array<{ detections?: unknown[]; error?: string } | undefined>;
  scores: IntakeFrameScore[];
  selectedIndices: number[];
}): IntakeDiagnostics {
  const result: IntakeDiagnostics["result"] = {};
  for (const key of [
    "tookMedication",
    "probability",
    "reason",
    "answer",
    "needsMoreImages",
    "organizerRecognized",
    "extractionObserved",
    "mouthContactObserved",
    "sameHandContinuity",
    "discardObserved",
    "stationaryFaceTouch",
    "evidence",
    "alternatives",
    "contradictoryEvidence",
    "deepAiVerificationAttempts",
  ]) {
    const value = input.result?.[key];
    if (
      typeof value === "string" ||
      typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value)) ||
      value === null
    )
      result[key] = value;
    else if (
      Array.isArray(value) &&
      value.every((item) => typeof item === "string")
    )
      result[key] = value;
  }
  const usage = input.result?.aiUsage as
    | { model?: string; totalTokens?: number; cost?: { totalUsd?: number } }
    | undefined;
  if (typeof usage?.model === "string") result.model = usage.model;
  if (typeof usage?.totalTokens === "number")
    result.totalTokens = usage.totalTokens;
  if (typeof usage?.cost?.totalUsd === "number")
    result.totalUsd = usage.cost.totalUsd;
  const scores = new Map(
    input.scores.map((score) => [score.frameIndex, score])
  );
  const selected = new Set(input.selectedIndices);
  return {
    runId: input.runId,
    completedAt: new Date().toISOString(),
    processingDurationMs: Math.max(0, input.processingDurationMs ?? Date.now() - input.startedAt),
    algorithm: input.algorithm,
    result,
    logs: [...input.logs],
    frames: input.timestamps.map((capturedAt, frameIndex) => ({
      frameIndex,
      capturedAt,
      detectionCount: input.analysis[frameIndex]?.detections?.length ?? null,
      error: input.analysis[frameIndex]?.error || null,
      selectedForEvidence: selected.has(frameIndex),
      score: scores.get(frameIndex) ?? null,
    })),
  };
}
