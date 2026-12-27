import { pairedDeviceHeaders } from "@/lib/devicePairing";
import type { MovementCoachSpeechSettings } from "@/lib/movementCoachSpeechSettings";

export class MovementCoachSpeaker {
  private readonly audioUrls = new Map<string, string>();
  private readonly pendingAudio = new Map<string, Promise<string>>();
  private activeAudio: HTMLAudioElement | null = null;
  private aiUnavailable = false;
  private generation = 0;

  constructor(
    private readonly settings: MovementCoachSpeechSettings,
    private readonly onSpeakingChange: (speaking: boolean) => void = () => undefined,
  ) {}

  preload(texts: string[]) {
    if (
      !this.settings.speechEnabled ||
      this.settings.speechModel === "system"
    ) {
      return;
    }
    const uniqueTexts = [...new Set(texts)];
    let nextIndex = 0;
    const preloadNext = async () => {
      while (!this.aiUnavailable) {
        const text = uniqueTexts[nextIndex];
        nextIndex += 1;
        if (!text) return;
        try {
          await this.audioUrl(text);
        } catch {
          this.aiUnavailable = true;
        }
      }
    };
    void Promise.all(
      Array.from({ length: Math.min(3, uniqueTexts.length) }, preloadNext)
    );
  }

  speak(text: string) {
    this.cancel();
    if (!this.settings.speechEnabled) return;
    const generation = this.generation;
    if (this.settings.speechModel === "system" || this.aiUnavailable) {
      this.speakWithSystemVoice(text, generation);
      return;
    }

    void this.audioUrl(text)
      .then((url) => {
        if (generation !== this.generation) return;
        const audio = new Audio(url);
        this.activeAudio = audio;
        audio.onplaying = () => {
          if (generation === this.generation) this.onSpeakingChange(true);
        };
        audio.onended = () => {
          if (this.activeAudio === audio) {
            this.activeAudio = null;
            this.onSpeakingChange(false);
          }
        };
        audio.onerror = () => {
          if (generation === this.generation) this.onSpeakingChange(false);
        };
        return audio.play().catch(() => {
          if (generation === this.generation) {
            this.speakWithSystemVoice(text, generation);
          }
        });
      })
      .catch(() => {
        this.aiUnavailable = true;
        if (generation === this.generation) {
          this.speakWithSystemVoice(text, generation);
        }
      });
  }

  cancel() {
    this.generation += 1;
    this.onSpeakingChange(false);
    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.currentTime = 0;
      this.activeAudio = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  dispose() {
    this.cancel();
    this.audioUrls.forEach((url) => URL.revokeObjectURL(url));
    this.audioUrls.clear();
    this.pendingAudio.clear();
  }

  private speakWithSystemVoice(text: string, generation: number) {
    if (
      generation !== this.generation ||
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "de-DE";
    utterance.rate = this.settings.speakingSpeed;
    utterance.pitch = 1.08;
    utterance.onstart = () => {
      if (generation === this.generation) this.onSpeakingChange(true);
    };
    utterance.onend = utterance.onerror = () => {
      if (generation === this.generation) this.onSpeakingChange(false);
    };
    window.speechSynthesis.speak(utterance);
  }

  private audioUrl(text: string): Promise<string> {
    const cached = this.audioUrls.get(text);
    if (cached) return Promise.resolve(cached);
    const pending = this.pendingAudio.get(text);
    if (pending) return pending;

    const request = fetch("/api/movement-coach/speech", {
      method: "POST",
      headers: pairedDeviceHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ text }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Speech request failed");
        const url = URL.createObjectURL(await response.blob());
        this.audioUrls.set(text, url);
        return url;
      })
      .finally(() => this.pendingAudio.delete(text));
    this.pendingAudio.set(text, request);
    return request;
  }
}
