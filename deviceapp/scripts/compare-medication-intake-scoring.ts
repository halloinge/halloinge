import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { compareIntakeFrameScoring } from "../src/components/AiScanner/VideoScanner/videoScan.intakeFrames";

type Diagnostics = {
  recordingId: string;
  algorithm?: Record<string, unknown>;
  frames?: Array<{
    frameIndex?: number;
    yolo?: { detections?: Array<{ class_name?: string }> } | null;
  }>;
};

type Recording = {
  id: string;
  name?: string;
  expectedMedicationProbability?: number;
};

type CaseResult = {
  id: string;
  title: string;
  expected: boolean;
  personFrames: number;
  legacyScore: number;
  handAwareScore: number;
  delta: number;
  legacyFrame: number | null;
  handAwareFrame: number | null;
  hand: string;
  continuity: number;
  completeness: number;
  handDistance: number | null;
  spatialScore: number;
  temporalScore: number;
};

const numberValue = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

function auc(cases: CaseResult[], score: (item: CaseResult) => number) {
  const positives = cases.filter((item) => item.expected);
  const negatives = cases.filter((item) => !item.expected);
  if (!positives.length || !negatives.length) return 0;
  let wins = 0;
  for (const positive of positives) {
    for (const negative of negatives) {
      const delta = score(positive) - score(negative);
      wins += delta > 0 ? 1 : delta === 0 ? 0.5 : 0;
    }
  }
  return wins / (positives.length * negatives.length);
}

function thresholdMetrics(
  cases: CaseResult[],
  score: (item: CaseResult) => number,
  threshold: number,
) {
  let truePositive = 0;
  let trueNegative = 0;
  let falsePositive = 0;
  let falseNegative = 0;
  for (const item of cases) {
    const predicted = score(item) >= threshold;
    if (item.expected && predicted) truePositive += 1;
    else if (!item.expected && !predicted) trueNegative += 1;
    else if (predicted) falsePositive += 1;
    else falseNegative += 1;
  }
  const recall = truePositive / Math.max(1, truePositive + falseNegative);
  const specificity = trueNegative / Math.max(1, trueNegative + falsePositive);
  return {
    threshold,
    accuracy: (truePositive + trueNegative) / Math.max(1, cases.length),
    balancedAccuracy: (recall + specificity) / 2,
    recall,
    specificity,
    truePositive,
    trueNegative,
    falsePositive,
    falseNegative,
  };
}

function bestThreshold(
  cases: CaseResult[],
  score: (item: CaseResult) => number,
) {
  const thresholds = Array.from(
    new Set([0, 35, 50, 100, ...cases.map(score)]),
  ).sort((left, right) => left - right);
  return thresholds
    .map((threshold) => thresholdMetrics(cases, score, threshold))
    .reduce((best, current) =>
      current.balancedAccuracy > best.balancedAccuracy ? current : best,
    );
}

const recordingsDirectory = resolve(
  process.argv[2] || ".local/test-recordings",
);
const diagnosticFiles = readdirSync(recordingsDirectory, {
  withFileTypes: true,
})
  .filter(
    (entry) =>
      entry.isDirectory() && entry.name.endsWith(".medication-diagnostics"),
  )
  .map((entry) => join(recordingsDirectory, entry.name, "diagnostics.json"))
  .filter(existsSync);

const results: CaseResult[] = [];
for (const diagnosticFile of diagnosticFiles) {
  const diagnostics = JSON.parse(
    readFileSync(diagnosticFile, "utf8"),
  ) as Diagnostics;
  const recordingId =
    diagnostics.recordingId || basename(diagnosticFile).split(".")[0];
  const metadataFile = join(recordingsDirectory, `${recordingId}.json`);
  if (!existsSync(metadataFile)) continue;
  const recording = JSON.parse(
    readFileSync(metadataFile, "utf8"),
  ) as Recording;
  const frames = diagnostics.frames || [];
  const finalFrameIndex = frames.reduce(
    (maximum, frame) => Math.max(maximum, numberValue(frame.frameIndex, 0)),
    0,
  );
  const analysis = new Array<NonNullable<Diagnostics["frames"]>[number]["yolo"]>(
    finalFrameIndex + 1,
  );
  let personFrames = 0;
  for (const frame of frames) {
    const frameIndex = numberValue(frame.frameIndex, -1);
    if (frameIndex < 0) continue;
    analysis[frameIndex] = frame.yolo;
    if (
      frame.yolo?.detections?.some(
        (detection) => detection.class_name === "person",
      )
    ) {
      personFrames += 1;
    }
  }
  const captureIntervalMs = numberValue(
    diagnostics.algorithm?.captureIntervalMs,
    1_000 / 15,
  );
  const yoloFrameStride = numberValue(
    diagnostics.algorithm?.yoloFrameStride,
    3,
  );
  const comparison = compareIntakeFrameScoring(
    analysis,
    Math.round(3_000 / captureIntervalMs),
    {
      sampleIntervalMs: captureIntervalMs,
      temporalWindowMs: numberValue(
        diagnostics.algorithm?.temporalWindowMs,
        1_000,
      ),
      frameStride: yoloFrameStride,
    },
  );
  results.push({
    id: recordingId,
    title: recording.name || recordingId,
    expected: numberValue(recording.expectedMedicationProbability, 0) >= 50,
    personFrames,
    legacyScore: comparison.legacy.event?.score || 0,
    handAwareScore: comparison.handAware.event?.score || 0,
    delta: comparison.peakScoreDelta,
    legacyFrame: comparison.legacy.event?.contactFrameIndex ?? null,
    handAwareFrame: comparison.handAware.event?.contactFrameIndex ?? null,
    hand: comparison.handAware.event?.hand || "none",
    continuity: comparison.handAware.event?.sameHandContinuity || 0,
    completeness: comparison.handAware.event?.sequenceCompleteness || 0,
    handDistance:
      comparison.handAware.frameScores.find(
        (score) =>
          score.frameIndex === comparison.handAware.event?.contactFrameIndex,
      )?.handDistance ?? null,
    spatialScore:
      comparison.handAware.frameScores.find(
        (score) =>
          score.frameIndex === comparison.handAware.event?.contactFrameIndex,
      )?.spatialScore || 0,
    temporalScore:
      comparison.handAware.frameScores.find(
        (score) =>
          score.frameIndex === comparison.handAware.event?.contactFrameIndex,
      )?.temporalScore || 0,
  });
}

const comparable = results.filter((item) => item.personFrames > 0);
console.table(
  results.map((item) => ({
    id: item.id.slice(0, 8),
    expected: item.expected ? "intake" : "no_intake",
    persons: item.personFrames,
    legacy: item.legacyScore.toFixed(2),
    handAware: item.handAwareScore.toFixed(2),
    delta: item.delta.toFixed(2),
    frames: `${item.legacyFrame ?? "-"}->${item.handAwareFrame ?? "-"}`,
    hand: item.hand,
    continuity: item.continuity.toFixed(0),
    completeness: item.completeness.toFixed(2),
    distance: item.handDistance?.toFixed(0) ?? "-",
    spatial: item.spatialScore.toFixed(0),
    temporal: item.temporalScore.toFixed(0),
  })),
);

const legacyAt35 = thresholdMetrics(comparable, (item) => item.legacyScore, 35);
const handAwareAt35 = thresholdMetrics(
  comparable,
  (item) => item.handAwareScore,
  35,
);
const summary = {
  recordings: results.length,
  comparable: comparable.length,
  excludedWithoutPerson: results.length - comparable.length,
  legacy: {
    auc: auc(comparable, (item) => item.legacyScore),
    at35: legacyAt35,
    bestThreshold: bestThreshold(comparable, (item) => item.legacyScore),
  },
  handAware: {
    auc: auc(comparable, (item) => item.handAwareScore),
    at35: handAwareAt35,
    bestThreshold: bestThreshold(comparable, (item) => item.handAwareScore),
  },
};
console.log(JSON.stringify(summary, null, 2));
