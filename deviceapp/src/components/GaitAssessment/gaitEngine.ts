import type { MediaPipePoseLandmark } from "../MovementCoach/movementCoachPoseProtocol";

export const GAIT_VERSION = "rgb-temporal-1";
export type GaitSettings = {
  durationSeconds: number;
  view: "side" | "front";
  distanceMeters: number | null;
};
export const DEFAULT_GAIT_SETTINGS: GaitSettings = {
  durationSeconds: 45,
  view: "side",
  distanceMeters: null,
};
export function parseGaitSettings(value: unknown): GaitSettings {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Ungültige Messeinstellungen.");
  const v = value as Record<string, unknown>;
  if (
    Object.keys(v).some(
      (key) => !["durationSeconds", "view", "distanceMeters"].includes(key),
    )
  )
    throw new Error("Unbekannte Messeinstellung.");
  if (
    typeof v.durationSeconds !== "number" ||
    !Number.isInteger(v.durationSeconds) ||
    v.durationSeconds < 20 ||
    v.durationSeconds > 120
  )
    throw new Error("Messdauer: 20 bis 120 Sekunden.");
  if (v.view !== "side" && v.view !== "front")
    throw new Error("Bitte eine Kameraansicht wählen.");
  if (
    v.distanceMeters !== null &&
    (typeof v.distanceMeters !== "number" ||
      !Number.isFinite(v.distanceMeters) ||
      v.distanceMeters < 1 ||
      v.distanceMeters > 10)
  )
    throw new Error("Referenzstrecke: 1 bis 10 Meter oder keine Strecke.");
  return {
    durationSeconds: v.durationSeconds,
    view: v.view,
    distanceMeters: v.distanceMeters as number | null,
  };
}

export type GaitSample = {
  t: number; // Capture/media time in milliseconds, never inference completion time.
  signal: number;
  root: number;
  size: number;
  issue: string | null;
};
export type GaitResult = {
  version: string;
  id: string;
  recordedAt: string;
  settings: GaitSettings;
  status: "estimated" | "insufficient";
  durationSeconds: number;
  analyzedSeconds: number;
  usablePercent: number;
  effectiveFps: number;
  longestGapMs: number;
  observedSteps: number | null;
  cadence: number | null;
  stepIntervalSeconds: number | null;
  intervalVariationPercent: number | null;
  intervals: number[];
  reasons: string[];
  speed: {
    metersPerSecond: number;
    distanceMeters: number;
    seconds: number;
    method: "manual-markers";
  } | null;
};

const REQUIRED = [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
export function gaitSample(
  t: number,
  landmarks: readonly MediaPipePoseLandmark[],
  personCount: number,
  settings: GaitSettings,
): GaitSample {
  const invalid = (issue: string): GaitSample => ({
    t,
    signal: 0,
    root: 0,
    size: 0,
    issue,
  });
  if (personCount !== 1)
    return invalid(
      personCount > 1
        ? "Mehrere Personen im Bild. Deine Begleitung kann neben der Kamera stehen."
        : "Stelle dich in den Rahmen, sodass dein ganzer Körper zu sehen ist.",
    );
  if (
    REQUIRED.some(
      (i) =>
        !landmarks[i] ||
        !Number.isFinite(landmarks[i].x) ||
        !Number.isFinite(landmarks[i].y) ||
        !(landmarks[i].visibility >= 0.65),
    )
  )
    return invalid(
      "Die Kamera sieht dich nicht vollständig. Halte Oberkörper, Beine und Füße frei.",
    );
  // A central ROI limits, but does NOT correct, unknown wide-angle distortion.
  if (REQUIRED.some((i) => landmarks[i].y < 0.06 || landmarks[i].y > 0.94))
    return invalid(
      "Gehe etwas zurück, bis Oberkörper und Füße in den Rahmen passen.",
    );
  if (REQUIRED.some((i) => landmarks[i].x < 0.12 || landmarks[i].x > 0.88))
    return invalid("Stelle dich weiter in die Mitte des Rahmens.");
  const shoulderY = (landmarks[11].y + landmarks[12].y) / 2;
  const footY = (landmarks[29].y + landmarks[30].y) / 2;
  const size = footY - shoulderY;
  if (size < 0.25)
    return invalid("Du bist noch weit weg. Komm einen kleinen Schritt näher.");
  const axis = settings.view === "side" ? "x" : "y";
  // Heel/forefoot average is more stable than an inferred ankle alone.
  const left = (landmarks[29][axis] + landmarks[31][axis]) / 2;
  const right = (landmarks[30][axis] + landmarks[32][axis]) / 2;
  return {
    t,
    signal: (left - right) / size,
    root: (landmarks[23][axis] + landmarks[24][axis]) / 2,
    size,
    issue: null,
  };
}

function quantile(values: number[], q: number) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * q)];
}
const average = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

type Event = { t: number; polarity: number };
function eventsInSegment(
  samples: GaitSample[],
  view: GaitSettings["view"],
): Event[] {
  if (samples.length < 24 || samples.at(-1)!.t - samples[0].t < 1800) return [];
  const sizes = samples.map((s) => s.size);
  const roots = samples.map((s) => s.root);
  // Reject stepping on the spot and static tracking oscillation.
  if (
    quantile(roots, 0.95) - quantile(roots, 0.05) <
      quantile(sizes, 0.5) * 0.12 &&
    (view === "side" ||
      quantile(sizes, 0.95) - quantile(sizes, 0.05) <
        quantile(sizes, 0.5) * 0.15)
  )
    return [];
  // Time-window smoothing preserves physical time under varying frame rate.
  const smoothed = samples.map((s, index) => {
    const neighbors: number[] = [];
    for (
      let j = Math.max(0, index - 5);
      j < Math.min(samples.length, index + 6);
      j++
    ) {
      if (Math.abs(samples[j].t - s.t) <= 65) neighbors.push(samples[j].signal);
    }
    return { ...s, signal: quantile(neighbors, 0.5) };
  });
  const values = smoothed.map((s) => s.signal);
  const range = quantile(values, 0.9) - quantile(values, 0.1);
  const minimumRange = view === "side" ? 0.12 : 0.045;
  if (range < minimumRange) return [];
  const threshold = Math.max(minimumRange / 2, range * 0.3);
  const center = (quantile(values, 0.9) + quantile(values, 0.1)) / 2;
  let direction = 0;
  let extreme = smoothed[0];
  const events: Event[] = [];
  for (const sample of smoothed.slice(1)) {
    if (!direction) {
      if (Math.abs(sample.signal - extreme.signal) >= threshold) {
        direction = sample.signal > extreme.signal ? 1 : -1;
        extreme = sample;
      }
      continue;
    }
    if (direction * (sample.signal - extreme.signal) >= 0) extreme = sample;
    else if (direction * (extreme.signal - sample.signal) >= threshold) {
      if (direction * (extreme.signal - center) >= threshold / 2)
        events.push({ t: extreme.t, polarity: direction });
      direction *= -1;
      extreme = sample;
    }
  }
  return events;
}

export function analyzeGait(
  samples: readonly GaitSample[],
  settings: GaitSettings,
  metadata: { id: string; recordedAt: string },
  manual: { start: number; end: number } | null = null,
): GaitResult {
  const clean = samples.filter((s) => Number.isFinite(s.t));
  const result: GaitResult = {
    version: GAIT_VERSION,
    ...metadata,
    settings: { ...settings },
    status: "insufficient",
    durationSeconds: 0,
    analyzedSeconds: 0,
    usablePercent: 0,
    effectiveFps: 0,
    longestGapMs: 0,
    observedSteps: null,
    cadence: null,
    stepIntervalSeconds: null,
    intervalVariationPercent: null,
    intervals: [],
    reasons: [],
    speed: null,
  };
  if (
    manual &&
    settings.distanceMeters !== null &&
    Number.isFinite(manual.start) &&
    Number.isFinite(manual.end)
  ) {
    const seconds = (manual.end - manual.start) / 1000;
    if (seconds >= 1 && seconds <= 120)
      result.speed = {
        metersPerSecond: settings.distanceMeters / seconds,
        distanceMeters: settings.distanceMeters,
        seconds,
        method: "manual-markers",
      };
  }
  if (clean.length < 2) {
    result.reasons.push("Zu wenige Kamerabilder für eine Auswertung.");
    return result;
  }
  if (clean.some((s, i) => i > 0 && s.t <= clean[i - 1].t)) {
    result.reasons.push(
      "Die Aufnahmezeitstempel sind nicht eindeutig. Bitte wiederholen.",
    );
    return result;
  }
  const elapsed = clean.at(-1)!.t - clean[0].t;
  result.durationSeconds = elapsed / 1000;
  result.effectiveFps = ((clean.length - 1) * 1000) / elapsed;
  const segments: GaitSample[][] = [];
  let segment: GaitSample[] = [];
  let usableMs = 0;
  for (let i = 0; i < clean.length; i++) {
    const s = clean[i];
    const previous = clean[i - 1];
    const gap = previous ? s.t - previous.t : 0;
    result.longestGapMs = Math.max(result.longestGapMs, gap);
    const jump =
      previous &&
      !previous.issue &&
      Math.abs(s.root - previous.root) > Math.max(s.size, previous.size) * 0.35;
    if (s.issue || gap > 200 || jump) {
      if (segment.length) segments.push(segment);
      segment = [];
    }
    if (!s.issue && !jump) {
      if (previous && !previous.issue && gap <= 200) usableMs += gap;
      segment.push(s);
    }
  }
  if (segment.length) segments.push(segment);
  result.usablePercent = elapsed > 0 ? (usableMs / elapsed) * 100 : 0;
  if (result.durationSeconds < 5)
    result.reasons.push("Die Aufnahme ist zu kurz (mindestens 5 Sekunden).");
  if (result.effectiveFps < 15)
    result.reasons.push(
      "Zu wenige ausgewertete Bilder pro Sekunde (mindestens 15).",
    );
  if (result.usablePercent < 80)
    result.reasons.push(
      "Beine oder Füße waren zu häufig verdeckt oder außerhalb des Messbereichs.",
    );
  const intervals: number[] = [];
  let usedEvents = 0;
  segments.forEach((part) => {
    // Break at turns: do not join outward and return gait into one cycle series.
    const axisRange =
      quantile(
        part.map((s) => s.root),
        0.95,
      ) -
      quantile(
        part.map((s) => s.root),
        0.05,
      );
    if (axisRange > 0.03) {
      let direction = 0;
      let extreme = part[0].root;
      let reversals = 0;
      for (const s of part) {
        if (!direction && Math.abs(s.root - extreme) > 0.03)
          direction = Math.sign(s.root - extreme);
        if (direction && direction * (s.root - extreme) > 0) extreme = s.root;
        else if (direction && direction * (extreme - s.root) > 0.04) {
          reversals++;
          direction *= -1;
          extreme = s.root;
        }
      }
      if (reversals) return; // A separate straight pass is required.
    }
    const events = eventsInSegment(part, settings.view);
    // Need a run of at least four consecutive plausible intervals; never bridge a pause.
    let run: number[] = [];
    const flush = () => {
      if (run.length >= 4) {
        intervals.push(...run);
        usedEvents += run.length + 1;
      }
      run = [];
    };
    for (let i = 1; i < events.length; i++) {
      const dt = (events[i].t - events[i - 1].t) / 1000;
      if (
        dt >= 0.25 &&
        dt <= 2.5 &&
        events[i].polarity !== events[i - 1].polarity
      )
        run.push(dt);
      else flush();
    }
    flush();
  });
  if (intervals.length < 6)
    result.reasons.push(
      "Zu wenige eindeutige Schritte in geraden Gehabschnitten. Gehe ohne Wende durch das Bild.",
    );
  if (result.reasons.length) return result;
  result.status = "estimated";
  result.intervals = intervals.slice(0, 400);
  result.observedSteps = usedEvents;
  result.analyzedSeconds = intervals.reduce((a, b) => a + b, 0);
  result.stepIntervalSeconds = average(intervals);
  result.cadence = 60 / result.stepIntervalSeconds;
  if (intervals.length >= 20) {
    const variance = average(
      intervals.map((t) => (t - result.stepIntervalSeconds!) ** 2),
    );
    result.intervalVariationPercent =
      (Math.sqrt(variance) / result.stepIntervalSeconds) * 100;
  }
  result.reasons.push(
    "Videobasierte Schätzung aus Fußbewegungen; keine Messung der Bodenkontaktzeiten.",
  );
  if (settings.view === "front")
    result.reasons.push(
      "Die Frontansicht ist bei verdeckten oder schlurfenden Füßen eingeschränkt.",
    );
  return result;
}
