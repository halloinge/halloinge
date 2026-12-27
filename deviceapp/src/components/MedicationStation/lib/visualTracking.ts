import type { Rect } from "@/lib/medicationStationSchema";
import type { PixelFrame } from "./detector";
import { objectFlow, pyramid, type Pyramid } from "./opticalFlow";

export type VisualTrack = {
  id: string;
  rect: Rect;
  state: "visible" | "lost";
  startedAt: number;
  lastSeenAt: number;
  lostAt: number | null;
  reason: string | null;
  trail: Array<{ x: number; y: number; at: number }>;
};
type Template = {
  pixels: number[];
  recent: number[];
  initial: Rect;
  referenceRect: Rect;
  track: VisualTrack;
};
const SIDE = 10;
const MAX_OBJECTS = 8;
// The video frame clock additionally rejects missing presentation timestamps.
const MAX_FRAME_GAP_MS = 150;
const REFERENCE_INTERVAL_MS = 100;
function pixels(frame: PixelFrame, r: Rect): number[] {
  const values: number[] = [];
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++) {
      // Bilinear colour patches avoid one-pixel quantization changing the
      // preferred scale repeatedly when a small pill moves by subpixels.
      const px = Math.min(
        frame.width - 1,
        Math.max(0, (r.x + ((x + 0.5) / SIDE) * r.w) * frame.width - 0.5)
      );
      const py = Math.min(
        frame.height - 1,
        Math.max(0, (r.y + ((y + 0.5) / SIDE) * r.h) * frame.height - 0.5)
      );
      const ix = Math.floor(px),
        iy = Math.floor(py),
        fx = px - ix,
        fy = py - iy;
      const x2 = Math.min(ix + 1, frame.width - 1),
        y2 = Math.min(iy + 1, frame.height - 1);
      for (let channel = 0; channel < 3; channel++) {
        const top =
          frame.data[(iy * frame.width + ix) * 4 + channel] * (1 - fx) +
          frame.data[(iy * frame.width + x2) * 4 + channel] * fx;
        const bottom =
          frame.data[(y2 * frame.width + ix) * 4 + channel] * (1 - fx) +
          frame.data[(y2 * frame.width + x2) * 4 + channel] * fx;
        values.push(top * (1 - fy) + bottom * fy);
      }
    }
  return values;
}
function difference(a: number[], b: number[]) {
  // Allow a small exposure shift, but retain colour to reject a neighbour.
  const shift = Math.max(
    -20,
    Math.min(20, a.reduce((sum, v, i) => sum + v - b[i], 0) / a.length)
  );
  return (
    a.reduce((sum, v, i) => sum + Math.abs(v - b[i] - shift), 0) / a.length
  );
}
function inside(r: Rect) {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 && r.y + r.h <= 1;
}
function center(r: Rect) {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** User-seeded visual correspondence, NOT pill classification or a medication assignment.
 * Optical flow links nearby frames; backwards correspondence and the original
 * colour template guard against gradual adaptation onto a hand/background.
 * A failed/ambiguous correspondence permanently ends this segment. Reappearance requires
 * a new human selection, never a guessed bridge across an invisible path.
 */
export class VisualTracker {
  private templates: Template[] = [];
  private width = 0;
  private height = 0;
  private lastAt: number | null = null;
  private referenceAt = 0;
  private previous: Pyramid | null = null;
  get tracks(): VisualTrack[] {
    return this.templates.map((t) => t.track);
  }
  reset() {
    this.templates = [];
    this.width = this.height = 0;
    this.lastAt = null;
    this.referenceAt = 0;
    this.previous = null;
  }
  add(frame: PixelFrame, rect: Rect, at: number): boolean {
    if (
      !Number.isFinite(at) ||
      ![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite) ||
      this.templates.length >= MAX_OBJECTS ||
      !inside(rect) ||
      rect.w * frame.width < 6 ||
      rect.h * frame.height < 6 ||
      rect.w > 0.15 ||
      rect.h > 0.15
    )
      return false;
    const sample = pixels(frame, rect);
    const mean = sample.reduce((s, v) => s + v, 0) / sample.length;
    if (sample.reduce((s, v) => s + Math.abs(v - mean), 0) / sample.length < 8)
      return false;
    this.width = frame.width;
    this.height = frame.height;
    this.lastAt = at;
    this.previous = pyramid(frame);
    this.referenceAt = at;
    this.templates.push({
      pixels: sample,
      recent: sample,
      initial: { ...rect },
      referenceRect: { ...rect },
      track: {
        id: `B${this.templates.length + 1}`,
        rect: { ...rect },
        state: "visible",
        startedAt: at,
        lastSeenAt: at,
        lostAt: null,
        reason: null,
        trail: [{ ...center(rect), at }],
      },
    });
    return true;
  }
  stop(at: number, reason: string) {
    for (const { track } of this.templates)
      if (track.state === "visible") {
        track.state = "lost";
        track.lostAt = at;
        track.reason = reason;
      }
  }
  update(frame: PixelFrame, at: number): VisualTrack[] {
    if (!Number.isFinite(at)) {
      this.stop(this.lastAt ?? 0, "Videozeit nicht lesbar.");
      return this.tracks;
    }
    if (frame.width !== this.width || frame.height !== this.height) {
      this.stop(at, "Bildformat geändert.");
      return this.tracks;
    }
    if (
      this.lastAt !== null &&
      (at - this.lastAt > MAX_FRAME_GAP_MS || at < this.lastAt)
    ) {
      this.stop(at, "Bildfolge unterbrochen oder zu langsam.");
    }
    if (at === this.lastAt) return this.tracks;
    this.lastAt = at;
    if (!this.templates.some(({ track }) => track.state === "visible"))
      return this.tracks;
    const current = pyramid(frame);
    const proposals = this.templates.map(
      ({ pixels: reference, recent, initial, referenceRect, track }) => {
        if (track.state === "lost" || !this.previous) return null;
        const old = referenceRect,
          flow = objectFlow(this.previous, current, old);
        if (!flow) return null;
        const origin = center(old);
        const candidates: Array<{
          rect: Rect;
          error: number;
          anchorError: number;
        }> = [];
        for (const scale of [0.98, 1, 1.02]) {
          const w = old.w * scale,
            h = old.h * scale;
          if (w < initial.w * 0.8 || w > initial.w * 1.25) continue;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const rect = {
                x: origin.x + flow.dx + dx / frame.width - w / 2,
                y: origin.y + flow.dy + dy / frame.height - h / 2,
                w,
                h,
              };
              if (!inside(rect)) continue;
              const candidate = pixels(frame, rect);
              candidates.push({
                rect,
                error: difference(recent, candidate),
                anchorError: difference(reference, candidate),
              });
            }
        }
        candidates.sort(
          (a, b) =>
            a.error + a.anchorError * 0.15 - b.error - b.anchorError * 0.15
        );
        const best = candidates[0];
        if (!best) return null;
        // Forward/backward flow alone can still jump to an identical neighbour.
        // Reject a second appearance match requiring no greater movement. Stable
        // neighbours outside this motion envelope do not end a continuous track.
        const bc = center(best.rect);
        const distance = Math.hypot(
          (bc.x - origin.x) * frame.width,
          (bc.y - origin.y) * frame.height
        );
        // Bound both correspondence displacement and work on large selections.
        if (distance > 30) return null;
        const radius = Math.ceil(distance + 2);
        for (let dy = -radius; dy <= radius; dy++)
          for (let dx = -radius; dx <= radius; dx++) {
            if (Math.hypot(dx, dy) > radius) continue;
            const r = {
              ...best.rect,
              x: origin.x + dx / frame.width - best.rect.w / 2,
              y: origin.y + dy / frame.height - best.rect.h / 2,
            };
            if (!inside(r)) continue;
            const rc = center(r);
            if (Math.hypot((rc.x - bc.x) / old.w, (rc.y - bc.y) / old.h) < 0.75)
              continue;
            const candidate = pixels(frame, r);
            if (
              difference(recent, candidate) < best.error * 1.3 + 2 &&
              difference(reference, candidate) <= 24
            )
              return { ...best, ambiguous: true };
          }
        return { ...best, ambiguous: false };
      }
    );

    for (let i = 0; i < this.templates.length; i++) {
      const track = this.templates[i].track,
        proposal = proposals[i];
      if (track.state === "lost") continue;
      const shared =
        proposal &&
        proposals.some((p, j) => {
          if (j === i || !p) return false;
          const a = center(p.rect),
            b = center(proposal.rect);
          return (
            Math.hypot((a.x - b.x) / track.rect.w, (a.y - b.y) / track.rect.h) <
            0.7
          );
        });
      if (
        !proposal ||
        proposal.error > 18 ||
        proposal.anchorError > 24 ||
        proposal.ambiguous ||
        shared
      ) {
        track.state = "lost";
        track.lostAt = at;
        track.reason =
          proposal?.ambiguous || shared
            ? "Ähnliche Bildstellen: Weg nicht mehr eindeutig."
            : "Objekt nicht mehr eindeutig sichtbar.";
        continue;
      }
      track.rect = proposal.rect;

      track.lastSeenAt = at;
      const point = { ...center(track.rect), at };
      const previous = track.trail.at(-1)!;
      if (Math.hypot(point.x - previous.x, point.y - previous.y) > 0.002)
        track.trail.push(point);
      if (track.trail.length > 300) track.trail.shift();
    }
    // Check every frame, but avoid accumulating template/scale errors faster
    // merely because the source has more frames. Hidden intermediate frames
    // still end the track above, before any reference can be refreshed.
    if (at - this.referenceAt >= REFERENCE_INTERVAL_MS - 1e-6) {
      this.previous = current;
      this.referenceAt = at;
      for (const t of this.templates)
        if (t.track.state === "visible") {
          t.recent = pixels(frame, t.track.rect);
          t.referenceRect = { ...t.track.rect };
        }
    }
    return this.tracks;
  }
}
