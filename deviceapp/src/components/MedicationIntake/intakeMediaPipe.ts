import { pairedDeviceHeaders } from "../../lib/devicePairing";
import type { IntakeFrame } from "./intakeObservation";
import type { DetailPoint, IntakePreviews, MediaPipeDetails, PreviewSelection } from "./intakePreviews";

const empty = (status: MediaPipeDetails["status"]): MediaPipeDetails => ({ version: 1, status, hands: [], faces: [] });

export function detailFrameIndices(count: number, selections: PreviewSelection[], limit = 30): number[] {
  const selected = new Set(selections.filter(s => Number.isInteger(s.frameIndex) && s.frameIndex >= 0 && s.frameIndex < count)
    .sort((a, b) => b.relevance - a.relevance).slice(0, limit).map(s => s.frameIndex));
  // Fill the remaining budget evenly across the recording, without duplicating requests.
  const remaining = Array.from({ length: count }, (_, i) => i).filter(i => !selected.has(i));
  const slots = Math.min(limit - selected.size, remaining.length);
  for (let i = 0; i < slots; i++) selected.add(remaining[Math.floor(i * remaining.length / slots)]);
  return [...selected].sort((a, b) => a - b);
}

export function scaleMediaPipe(value: unknown, width: number, height: number): MediaPipeDetails {
  const data = value as MediaPipeDetails;
  if (!data || data.version !== 1 || data.status !== "ready" || !Array.isArray(data.hands) || data.hands.length > 2 ||
      !Array.isArray(data.faces) || data.faces.length > 2) throw new Error("Invalid detail response");
  const point = (p: DetailPoint): DetailPoint => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)
      throw new Error("Invalid detail coordinate");
    return { x: Math.round(p.x * width * 10) / 10, y: Math.round(p.y * height * 10) / 10 };
  };
  return { version: 1, status: "ready", hands: data.hands.map(hand => {
    if (!["left", "right", "unknown"].includes(hand.side) || !Array.isArray(hand.points) || hand.points.length !== 21)
      throw new Error("Invalid hand");
    return { side: hand.side, points: hand.points.map(point) };
  }), faces: data.faces.map(face => {
    if (!Array.isArray(face.contours) || face.contours.length > 5) throw new Error("Invalid face");
    return { contours: face.contours.map(contour => {
      if (!["lips", "eyes", "face"].includes(contour.kind) || !Array.isArray(contour.points) || contour.points.length < 2 || contour.points.length > 64)
        throw new Error("Invalid contour");
      return { kind: contour.kind, points: contour.points.map(point) };
    }) };
  }) };
}

export async function addMediaPipeDetails(previews: IntakePreviews, frames: IntakeFrame[], selections: PreviewSelection[],
  options: { allFrames?: boolean; fetch?: typeof fetch; now?: () => number; budgetMs?: number; shouldContinue?: () => boolean } = {}): Promise<IntakePreviews> {
  if (!previews.background || previews.status !== "ready") return previews;
  const request = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const deadline = now() + (options.budgetMs ?? (options.allFrames ? Infinity : 45_000));
  const results = previews.frames.map(frame => ({ ...frame, mediaPipe: empty("skipped") }));
  let failures = 0;
  for (const index of detailFrameIndices(Math.min(frames.length, results.length), selections, options.allFrames ? frames.length : 30)) {
    if (now() >= deadline || options.shouldContinue?.() === false) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(14_000, deadline - now()));
    try {
      const response = await request("/api/mediapipe", {
        method: "POST", headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ image: frames[index].image }), signal: controller.signal,
      });
      if (!response.ok) throw new Error("Detail request failed");
      const size = results[index].image ?? previews.background;
      results[index].mediaPipe = scaleMediaPipe(await response.json(), size.width, size.height);
      failures = 0;
    } catch {
      results[index].mediaPipe = empty("unavailable");
      failures++;
    } finally { clearTimeout(timer); }
    // Missing/busy service: stop retrying; do not hold up the other images.
    if (failures >= 2) break;
  }
  return { ...previews, frames: results };
}
