import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { analyzeVideo } from "../server/services/gpt-analyzer";
import { medicationEventFrameIndices } from "../src/components/AiScanner/VideoScanner/medicationEvidenceFrames";
import { compareIntakeFrameScoring } from "../src/components/AiScanner/VideoScanner/videoScan.intakeFrames";

type DiagnosticFrame = {
  frameIndex: number;
  offsetMs: number;
  capturedAt?: string;
  imageFileName: string;
  yolo: { detections?: Array<Record<string, unknown>> } | null;
};

type Diagnostics = {
  recordingId: string;
  algorithm: Record<string, unknown>;
  frames: DiagnosticFrame[];
};

const numberValue = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

function usageCost(result: Record<string, unknown> | undefined) {
  const usage = result?.aiUsage as
    | { cost?: { totalUsd?: number }; totalTokens?: number }
    | undefined;
  return {
    totalUsd: numberValue(usage?.cost?.totalUsd, 0),
    totalTokens: numberValue(usage?.totalTokens, 0),
  };
}

function summarizedResult(result: Record<string, unknown> | undefined) {
  return {
    tookMedication: result?.tookMedication,
    probability: result?.probability,
    organizerRecognized: result?.organizerRecognized,
    extractionObserved: result?.extractionObserved,
    mouthContactObserved: result?.mouthContactObserved,
    sameHandContinuity: result?.sameHandContinuity,
    discardObserved: result?.discardObserved,
    stationaryFaceTouch: result?.stationaryFaceTouch,
    contradictoryEvidence: result?.contradictoryEvidence,
    reason: result?.reason,
    usage: usageCost(result),
  };
}

const recordingId = process.argv[2];
if (!recordingId) {
  throw new Error("Usage: compare-medication-evidence.ts <recording-id>");
}

const recordingsDirectory = resolve(
  process.argv[3] || ".local/test-recordings",
);
const diagnosticsDirectoryName = readdirSync(recordingsDirectory).find(
  (name) =>
    name.startsWith(`${recordingId}.`) &&
    name.endsWith(".medication-diagnostics"),
);
if (!diagnosticsDirectoryName) {
  throw new Error(`No medication diagnostics found for ${recordingId}`);
}
const diagnosticsDirectory = join(
  recordingsDirectory,
  diagnosticsDirectoryName,
);
const diagnosticsFile = join(diagnosticsDirectory, "diagnostics.json");
const diagnostics = JSON.parse(
  readFileSync(diagnosticsFile, "utf8"),
) as Diagnostics;
const frameByIndex = new Map(
  diagnostics.frames.map((frame) => [frame.frameIndex, frame]),
);
const finalFrameIndex = Math.max(
  0,
  ...diagnostics.frames.map((frame) => frame.frameIndex),
);
const analysis = new Array<DiagnosticFrame["yolo"]>(finalFrameIndex + 1);
for (const frame of diagnostics.frames) analysis[frame.frameIndex] = frame.yolo;

const captureIntervalMs = numberValue(
  diagnostics.algorithm.captureIntervalMs,
  1_000 / 15,
);
const yoloFrameStride = numberValue(diagnostics.algorithm.yoloFrameStride, 3);
const comparison = compareIntakeFrameScoring(
  analysis,
  Math.round(3_000 / captureIntervalMs),
  {
    sampleIntervalMs: captureIntervalMs,
    temporalWindowMs: numberValue(
      diagnostics.algorithm.temporalWindowMs,
      1_000,
    ),
    frameStride: yoloFrameStride,
  },
);
const contactFrameIndex = comparison.legacy.event?.contactFrameIndex;
if (contactFrameIndex === null || contactFrameIndex === undefined) {
  throw new Error("The baseline scorer found no contact frame");
}
const baselineIndices = [
  contactFrameIndex - yoloFrameStride,
  contactFrameIndex,
  contactFrameIndex + yoloFrameStride,
];
const stageIndices = medicationEventFrameIndices(
  comparison.handAware.frameScores,
  yoloFrameStride,
);

function evidence(indices: number[]) {
  return indices.map((frameIndex) => {
    const frame = frameByIndex.get(frameIndex);
    if (!frame) throw new Error(`Diagnostic frame ${frameIndex} is missing`);
    const imageFile = join(diagnosticsDirectory, frame.imageFileName);
    if (!existsSync(imageFile)) throw new Error(`Missing ${imageFile}`);
    return {
      image: `data:image/jpeg;base64,${readFileSync(imageFile).toString("base64")}`,
      metadata: {
        frameIndex,
        offsetMs: frame.offsetMs,
        capturedAt: frame.capturedAt,
      },
    };
  });
}

async function runVariant(indices: number[]) {
  const selected = evidence(indices);
  return analyzeVideo({
    detect: "intake",
    images: selected.map((entry) => entry.image),
    frameMetadata: selected.map((entry) => entry.metadata),
    verificationFocus: "standard",
  });
}

async function main() {
  const maximumBudgetUsd = numberValue(
    Number(process.env.MAX_COMPARISON_USD),
    0.03,
  );
  if (process.env.COMPARISON_STAGE_ONLY === "1") {
    const stageAware = await runVariant(stageIndices);
    const totalUsd = usageCost(stageAware).totalUsd;
    console.log(
      JSON.stringify(
        {
          recordingId,
          maximumBudgetUsd,
          totalUsd,
          withinBudget: totalUsd <= maximumBudgetUsd,
          stageIndices,
          stageAware: summarizedResult(stageAware),
        },
        null,
        2,
      ),
    );
    if (totalUsd > maximumBudgetUsd) process.exitCode = 3;
    return;
  }
  const baseline = await runVariant(baselineIndices);
  const baselineCost = usageCost(baseline).totalUsd;
  if (baselineCost > maximumBudgetUsd / 2) {
    console.log(
      JSON.stringify(
        {
          recordingId,
          stopped: "Baseline consumed more than half of the comparison budget",
          maximumBudgetUsd,
          baselineIndices,
          baseline: summarizedResult(baseline),
        },
        null,
        2,
      ),
    );
    process.exitCode = 2;
    return;
  }
  const stageAware = await runVariant(stageIndices);
  const totalUsd = baselineCost + usageCost(stageAware).totalUsd;
  console.log(
    JSON.stringify(
      {
        recordingId,
        maximumBudgetUsd,
        totalUsd,
        withinBudget: totalUsd <= maximumBudgetUsd,
        baselineIndices,
        stageIndices,
        baseline: summarizedResult(baseline),
        stageAware: summarizedResult(stageAware),
      },
      null,
      2,
    ),
  );
  if (totalUsd > maximumBudgetUsd) process.exitCode = 3;
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
