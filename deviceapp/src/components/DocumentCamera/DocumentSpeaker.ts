import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { documentPages } from "./documentPages";

export type DocumentSpeechState = "idle" | "loading" | "playing" | "error";

/** Plays bounded document sections without relying on Electron's system voices. */
export class DocumentSpeaker {
  private request: AbortController | null = null;
  private audio: HTMLAudioElement | null = null;
  private volume = 1;

  constructor(
    private readonly onState: (state: DocumentSpeechState) => void,
    private readonly onPage: (page: number) => void,
  ) {}

  setVolume(percent: number) {
    this.volume = Math.max(0, Math.min(1, percent / 100));
    if (this.audio) this.audio.volume = this.volume;
  }

  stop() {
    this.request?.abort();
    this.request = null;
    this.onState("idle");
  }

  async speak(pages: readonly string[], start: number) {
    this.stop();
    const request = new AbortController();
    this.request = request;
    try {
      for (let page = start; page < pages.length; page++) {
        if (request.signal.aborted) return;
        this.onPage(page);
        // documentPages may include a trailing word boundary beyond its limit.
        for (const text of documentPages(pages[page], 1199)) {
          if (!text.trim()) continue;
          if (request.signal.aborted) return;
          this.onState("loading");
          const response = await fetch("/api/documents/speech", {
            method: "POST",
            headers: pairedDeviceHeaders({ "content-type": "application/json" }),
            body: JSON.stringify({ text }),
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(40_000)]),
          });
          if (!response.ok) throw new Error("Speech unavailable");
          const blob = await response.blob();
          if (request.signal.aborted) return;
          const url = URL.createObjectURL(blob);
          try { await this.play(url, request.signal); }
          finally { URL.revokeObjectURL(url); }
        }
      }
      if (!request.signal.aborted) { this.request = null; this.onState("idle"); }
    } catch {
      if (request.signal.aborted) return;
      this.request = null;
      this.onState("error");
    }
  }

  private play(url: string, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const audio = new Audio(url);
      this.audio = audio;
      audio.volume = this.volume;
      let finished = false;
      const finish = (failed = false) => {
        if (finished) return;
        finished = true;
        audio.onended = null;
        audio.onerror = null;
        signal.removeEventListener("abort", cancel);
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        if (this.audio === audio) this.audio = null;
        if (failed) reject(new Error("Audio playback failed"));
        else resolve();
      };
      const cancel = () => finish();
      signal.addEventListener("abort", cancel, { once: true });
      audio.onended = () => finish();
      audio.onerror = () => finish(true);
      if (signal.aborted) { finish(); return; }
      void audio.play().then(() => {
        if (!finished && !signal.aborted) this.onState("playing");
      }).catch(() => finish(true));
    });
  }
}
