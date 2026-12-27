import type { GaitSample, GaitSettings } from "./gaitEngine";

export const GAIT_CHECKING =
  "Bleibe kurz ruhig stehen. Die Kamera prüft deine Position.";
export const GAIT_CAMERA_INTERRUPTED =
  "Das Kamerabild stockt. Bitte warte kurz.";
const SLOW_CAMERA =
  "Das Kamerabild ist zu langsam. Bitte lass dir beim Prüfen des Geräts helfen.";
const UNSTABLE_POSE =
  "Die Kamera erkennt dich noch nicht sicher. Bleibe mit beiden Füßen im Rahmen.";

export function gaitReadyText(view: GaitSettings["view"]) {
  return view === "side"
    ? "Du bist gut zu sehen. Stehe seitlich zur Kamera und starte die Messung."
    : "Du bist gut zu sehen. Schau zur Kamera und starte die Messung.";
}

export function gaitWalkingText(view: GaitSettings["view"]) {
  return view === "side"
    ? "Gehe in deinem Tempo seitlich durch den Rahmen. Wende erst außerhalb."
    : "Gehe in deinem Tempo gerade auf die Kamera zu. Bleibe im Rahmen.";
}

/** Stabilizes guidance only. Raw samples still go unchanged to analyzeGait. */
export class GaitFeedbackTracker {
  private recent: GaitSample[] = [];
  private ready = false;
  private badSince: number | null = null;
  private candidate: string | null = null;
  private candidateSince = 0;
  private issue: string | null = null;
  private shownAt = -Infinity;

  push(sample: GaitSample) {
    const previous = this.recent.at(-1);
    if (previous && (sample.t <= previous.t || sample.t - previous.t > 200)) {
      this.recent = [];
      this.ready = false;
      this.badSince = null;
      this.candidate = null;
      this.candidateSince = sample.t;
      this.issue = null;
      this.shownAt = -Infinity;
    }
    this.recent.push(sample);
    this.recent = this.recent.filter((s) => sample.t - s.t <= 2500);
    const span = sample.t - this.recent[0].t;
    let usableMs = 0;
    for (let i = 1; i < this.recent.length; i++) {
      if (!this.recent[i - 1].issue && !this.recent[i].issue)
        usableMs += this.recent[i].t - this.recent[i - 1].t;
    }
    const usable = span > 0 ? usableMs / span : 0;
    const fps = span > 0 ? ((this.recent.length - 1) * 1000) / span : 0;
    const lastGood = this.recent.findLast((s) => !s.issue);

    // One uncertain frame must not restart the whole two-second preparation.
    // Sustained loss still locks Start; reacquisition needs a fresh good window.
    if (this.ready) {
      const good =
        usable >= 0.8 &&
        fps >= 15 &&
        lastGood !== undefined &&
        sample.t - lastGood.t <= 300;
      this.badSince = good ? null : this.badSince ?? sample.t;
      if (this.badSince !== null && sample.t - this.badSince >= 500)
        this.ready = false;
    } else if (span >= 2000 && usable >= 0.9 && fps >= 15 && !sample.issue) {
      this.ready = true;
      this.badSince = null;
    }

    const candidate =
      sample.issue ?? (span >= 2000 && fps < 15 ? SLOW_CAMERA : null);
    if (candidate !== this.candidate) {
      this.candidate = candidate;
      this.candidateSince = sample.t;
    }
    const confirmed =
      sample.t - this.candidateSince >= (candidate ? 800 : 1200);
    if (
      confirmed &&
      sample.t - this.shownAt >= 2000 &&
      candidate !== this.issue
    ) {
      this.issue = candidate;
      this.shownAt = sample.t;
    }
    // Alternating uncertain body parts may never produce one sustained reason.
    if (
      !this.issue &&
      !confirmed &&
      span >= 2000 &&
      usable < 0.5 &&
      sample.t - this.shownAt >= 2000
    ) {
      this.issue = UNSTABLE_POSE;
      this.shownAt = sample.t;
    }
    // A positive start prompt and the enabled button always agree.
    if (this.issue) this.ready = false;
    return { ready: this.ready, issue: this.issue };
  }
}
