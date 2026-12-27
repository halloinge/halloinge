import type { Detection } from "./detector";
import type { Rect, Zone } from "@/lib/medicationStationSchema";
import { appearanceOf, appearanceChanged, type Appearance } from "./appearance";
export type Point = { x: number; y: number; at: number; breakBefore?: boolean };
export type Track = Detection & {
  id: string;
  state: "tentative" | "visible" | "occluded" | "lost";
  hits: number;
  firstSeen: number;
  lastSeen: number;
  vx: number;
  vy: number;
  trail: Point[];
  medicineId: string | null;
  portion: number;
  needsReview: boolean;
  uncertainAt: number;
  candidateZone: string | null;
  zoneId: string | null;
  zoneSince: number;
  reviewedAt: number | null;
  packageEvidenceId?: string | null;
  appearanceReference?: Appearance;
  appearanceDeviationFrames?: number;
};
export type TrackEvent = {
  id: number;
  at: number;
  type:
    | "appeared"
    | "gap"
    | "reacquired"
    | "entered"
    | "left"
    | "assigned"
    | "ambiguous"
    | "lost"
    | "reset";
  trackId: string;
  zoneId?: string;
  medicineId?: string;
  portion?: number;
  packageEvidenceId?: string;
  detail: string;
};
function contains(r: Rect, p: Rect) {
  return (
    p.x >= r.x && p.y >= r.y && p.x + p.w <= r.x + r.w && p.y + p.h <= r.y + r.h
  );
}
export function zoneFor(d: Detection, zones: Zone[]): string | null {
  const matches = zones.filter((z) => contains(z.rect, d.rect));
  return matches.length === 1 ? matches[0].id : null;
}
/** Rectangular Hungarian assignment, including an independent unmatched column per track. */
function assignment(cost: number[][]): number[] {
  const n = cost.length,
    m = cost[0]?.length ?? 0;
  if (!n) return [];
  const u = Array(n + 1).fill(0),
    v = Array(m + 1).fill(0),
    p = Array(m + 1).fill(0),
    way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = Array(m + 1).fill(Infinity),
      used = Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity,
        j1 = 0;
      for (let j = 1; j <= m; j++)
        if (!used[j]) {
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < min[j]) {
            min[j] = cur;
            way[j] = j0;
          }
          if (min[j] < delta) {
            delta = min[j];
            j1 = j;
          }
        }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else min[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }
  const result = Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) result[p[j] - 1] = j - 1;
  return result;
}
export class PillTracker {
  tracks: Track[] = [];
  events: TrackEvent[] = [];
  private nextId = 1;
  private nextEvent = 1;
  private lastFrame = 0;
  droppedEvents = 0;
  private event(
    at: number,
    type: TrackEvent["type"],
    trackId: string,
    detail: string,
    extra: Partial<TrackEvent> = {}
  ) {
    this.events.push({
      id: this.nextEvent++,
      at,
      type,
      trackId,
      detail,
      ...extra,
    });
    if (this.events.length > 1000) {
      this.events.shift();
      this.droppedEvents++;
    }
  }
  reset(at: number) {
    this.tracks = [];
    this.lastFrame = 0;
    this.event(
      at,
      "reset",
      "—",
      "Tracking zurückgesetzt. Vorherige Fachstände sind ungültig."
    );
  }
  invalidate(at: number, detail: string) {
    for (const t of this.tracks)
      if (t.state !== "lost") {
        if (!t.needsReview) this.event(at, "gap", t.id, detail);
        t.needsReview = true;
        t.uncertainAt = at;
        t.state = "occluded";
        t.appearanceDeviationFrames = 0;
        t.zoneId = null;
        t.candidateZone = null;
      }
  }
  assign(
    id: string,
    medicineId: string,
    portion: number,
    at: number,
    packageEvidenceId?: string
  ) {
    const t = this.tracks.find((t) => t.id === id && t.state === "visible");
    if (!t) return false;
    t.medicineId = medicineId;
    t.portion = portion;
    t.needsReview = false;
    t.reviewedAt = at;
    t.packageEvidenceId = packageEvidenceId ?? null;
    t.appearanceReference = appearanceOf(t);
    t.appearanceDeviationFrames = 0;
    this.event(
      at,
      "assigned",
      id,
      packageEvidenceId
        ? "Entnahme aus der dokumentierten Packung und Tablette vom Menschen bestätigt. Verdeckt gebliebene Wege sind nicht automatisch belegt."
        : "Tablette und Herkunft vom Menschen bestätigt; ohne Packungsbeleg.",
      {
        medicineId,
        portion,
        ...(packageEvidenceId ? { packageEvidenceId } : {}),
      }
    );
    return true;
  }
  update(detections: Detection[], at: number, zones: Zone[]): Track[] {
    if (this.lastFrame && at - this.lastFrame > 550)
      this.invalidate(at, "Bildfolge unterbrochen; Zuordnung erneut prüfen.");
    this.lastFrame = at;
    const active = this.tracks.filter(
      (t) => at - t.lastSeen <= 2200 && t.state !== "lost"
    );
    const costs = active.map((t) => {
      const dt = Math.min((at - t.lastSeen) / 1000, 0.4);
      const px = t.x + t.vx * dt,
        py = t.y + t.vy * dt;
      return [
        ...detections.map((d) => {
          const dist = Math.hypot(d.x - px, d.y - py);
          const ratio = d.area / t.area,
            color = Math.hypot(...d.color.map((c, i) => c - t.color[i]));
          if (
            dist > Math.min(0.12, 0.025 + dt * 0.6) ||
            ratio < 0.4 ||
            ratio > 2.5 ||
            color > 0.5
          )
            return 100;
          return dist + Math.abs(Math.log(ratio)) * 0.015 + color * 0.04;
        }),
        ...active.map(() => 0.14),
      ];
    });
    const assigned = assignment(costs),
      used = new Set<number>();
    active.forEach((t, i) => {
      const j = assigned[i];
      if (j < 0 || j >= detections.length || costs[i][j] >= 0.14) return;
      const d = detections[j];
      const interrupted = t.state === "occluded";
      used.add(j);
      const alternative = costs[i]
        .slice(0, detections.length)
        .some(
          (c, k) => k !== j && c < 0.14 && Math.abs(c - costs[i][j]) < 0.012
        );
      const shared = costs.some(
        (row, k) =>
          k !== i && row[j] < 0.14 && Math.abs(row[j] - costs[i][j]) < 0.012
      );
      if (alternative || shared) t.uncertainAt = at;
      if ((alternative || shared) && !t.needsReview) {
        t.needsReview = true;
        t.uncertainAt = at;
        this.event(
          at,
          "ambiguous",
          t.id,
          "Ähnliche Objekte kreuzen sich. Identität erneut prüfen."
        );
      }
      const gap = at - t.lastSeen;
      if (gap > 250) {
        t.needsReview = true;
        t.uncertainAt = at;
        t.zoneId = null;
        t.candidateZone = null;
        this.event(
          at,
          "reacquired",
          t.id,
          "Objekt wieder sichtbar; verdeckter Weg bleibt ungeklärt."
        );
      }
      const dt = Math.max(gap / 1000, 0.02);
      const speed = Math.hypot(d.x - t.x, d.y - t.y) / dt;
      t.vx = Math.max(
        -0.6,
        Math.min(0.6, 0.5 * t.vx + (0.5 * (d.x - t.x)) / dt)
      );
      t.vy = Math.max(
        -0.6,
        Math.min(0.6, 0.5 * t.vy + (0.5 * (d.y - t.y)) / dt)
      );
      if (t.appearanceReference) {
        t.appearanceDeviationFrames = appearanceChanged(
          t.appearanceReference,
          appearanceOf(d)
        )
          ? (t.appearanceDeviationFrames ?? 0) + 1
          : 0;
        if (t.appearanceDeviationFrames >= 3 && !t.needsReview) {
          t.needsReview = true;
          t.uncertainAt = at;
          this.event(
            at,
            "ambiguous",
            t.id,
            "Farbe, Form oder Bildgröße weichen vom bestätigten Objekt ab. Tablette erneut prüfen."
          );
        }
      }
      Object.assign(t, d);
      t.lastSeen = at;
      t.hits++;
      t.state = t.hits >= 3 ? "visible" : "tentative";
      const previousPoint = t.trail.at(-1);
      if (
        interrupted ||
        !previousPoint ||
        Math.hypot(t.x - previousPoint.x, t.y - previousPoint.y) > 0.0015
      )
        t.trail.push({ x: t.x, y: t.y, at, breakBefore: interrupted });
      if (t.trail.length > 140) t.trail.shift();
      const zone = zoneFor(d, zones);
      if (t.zoneId && t.zoneId !== zone) {
        this.event(at, "left", t.id, "Objekt aus Fach entfernt.", {
          zoneId: t.zoneId,
        });
        t.zoneId = null;
      }
      if (zone !== t.candidateZone || speed > 0.05) {
        t.candidateZone = zone;
        t.zoneSince = at;
      }
      if (
        zone &&
        t.zoneId !== zone &&
        at - t.zoneSince >= 800 &&
        t.state === "visible"
      ) {
        t.zoneId = zone;
        this.event(
          at,
          "entered",
          t.id,
          t.needsReview
            ? "Objekt im Fach; Zuordnung ungeklärt."
            : "Zugeordnetes Objekt liegt im Fach.",
          { zoneId: zone }
        );
      }
    });
    for (const t of this.tracks) {
      const age = at - t.lastSeen;
      if (age > 0 && t.state !== "lost" && t.state !== "occluded") {
        t.appearanceDeviationFrames = 0;
        t.state = "occluded";
        t.needsReview = true;
        t.uncertainAt = at;
        t.candidateZone = null;
        this.event(
          at,
          "gap",
          t.id,
          "Objekt verdeckt oder nicht mehr erkennbar."
        );
      }
      if (age > 2200 && t.state !== "lost") {
        t.state = "lost";
        t.zoneId = null;
        this.event(
          at,
          "lost",
          t.id,
          "Spur verloren. Kein bestätigter Fachinhalt."
        );
      }
    }
    detections.forEach((d, j) => {
      if (
        used.has(j) ||
        this.tracks.filter((t) => t.state !== "lost").length >= 100
      )
        return;
      const id = `T${String(this.nextId++).padStart(3, "0")}`;
      this.tracks.push({
        ...d,
        id,
        state: "tentative",
        hits: 1,
        firstSeen: at,
        lastSeen: at,
        vx: 0,
        vy: 0,
        trail: [{ x: d.x, y: d.y, at }],
        medicineId: null,
        portion: 1,
        needsReview: true,
        uncertainAt: at,
        candidateZone: zoneFor(d, zones),
        zoneId: null,
        zoneSince: at,
        reviewedAt: null,
      });
      this.event(
        at,
        "appeared",
        id,
        "Kleines Objekt erkannt. Tablette und Herkunft noch nicht bestätigt."
      );
    });
    // Retain recent lost tracks for review; IDs are never reused in a session.
    const recentLost = this.tracks.filter((t) => t.state === "lost").slice(-40);
    this.tracks = [
      ...this.tracks.filter((t) => t.state !== "lost"),
      ...recentLost,
    ];
    return this.tracks;
  }
}
