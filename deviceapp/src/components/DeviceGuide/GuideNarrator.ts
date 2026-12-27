import type { AddressMode } from "@/lib/deviceAddress";
import { pairedDeviceHeaders } from "@/lib/devicePairing";
import type { GuideSpeechId } from "@/lib/deviceGuide";

export type NarrationState = "idle" | "loading" | "playing" | "error";

/** One request/playback at a time; changing a page releases the previous audio. */
export class GuideNarrator {
  private request: AbortController | null = null;
  private audio: HTMLAudioElement | null = null;
  private url: string | null = null;
  private volume = 1;

  constructor(private readonly onState: (state: NarrationState) => void) {}

  setVolume(percent: number) {
    this.volume = Math.max(0, Math.min(1, percent / 100));
    if (this.audio) this.audio.volume = this.volume;
  }

  stop() {
    this.request?.abort();
    this.request = null;
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.audio.load();
      this.audio = null;
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.onState("idle");
  }

  async speak(id: GuideSpeechId, addressMode: AddressMode = "formal") {
    this.stop();
    const request = new AbortController();
    this.request = request;
    this.onState("loading");
    try {
      const response = await fetch("/api/guide/speech", {
        method: "POST",
        headers: pairedDeviceHeaders({ "content-type": "application/json" }),
        body: JSON.stringify({ id, addressMode }),
        signal: request.signal,
      });
      if (!response.ok) throw new Error("Speech unavailable");
      const blob = await response.blob();
      if (request.signal.aborted) return;
      this.url = URL.createObjectURL(blob);
      const audio = new Audio(this.url);
      this.audio = audio;
      audio.volume = this.volume;
      audio.onended = () => this.stop();
      audio.onerror = () => { this.stop(); this.onState("error"); };
      await audio.play();
      if (!request.signal.aborted) this.onState("playing");
    } catch {
      if (request.signal.aborted) return;
      this.stop();
      this.onState("error");
    }
  }
}
