import { localGermanVoice } from "@/lib/selectionSpeech";

export type ReadingPart = { start: number; end: number; paragraph: number };
export const rates = [
  { rate: 0.9, label: "Normal" },
  { rate: 0.7, label: "Langsam" },
  { rate: 1.15, label: "Schnell" },
];

export function splitLetter(text: string): ReadingPart[] {
  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("de", { granularity: "sentence" })
    : null;
  let offset = 0;
  const parts: ReadingPart[] = [];
  text.split("\n").forEach((line, paragraph) => {
    const sentences = segmenter
      ? Array.from(segmenter.segment(line), item => item.segment)
      : line.split(/(?<=[.!?])(?=\s)/u);
    let cursor = 0;
    for (const sentence of sentences) {
      const start = line.indexOf(sentence, cursor);
      cursor = start + sentence.length;
      if (sentence.trim()) parts.push({ start: offset + start, end: offset + cursor, paragraph });
    }
    offset += line.length + 1;
  });
  return parts;
}

export function pageAt(pages: readonly string[], offset: number) {
  let end = 0;
  const index = pages.findIndex(page => (end += page.length) > offset);
  return index < 0 ? Math.max(0, pages.length - 1) : index;
}

export function localVoice() {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return undefined;
  return localGermanVoice(window.speechSynthesis.getVoices());
}

export class LetterVoice {
  private speaking: SpeechSynthesisUtterance | null = null;
  private volume = 1;
  private resume: ((rate: number) => void) | null = null;

  constructor(
    private readonly state: (value: "idle" | "playing" | "error") => void,
    private readonly position: (part: ReadingPart, offset: number) => void,
  ) {}

  setVolume(percent: number) {
    this.volume = Math.min(1, Math.max(0, percent / 100));
  }

  changeRate(rate: number) {
    this.resume?.(rate);
  }

  stop() {
    this.resume = null;
    if (this.speaking) {
      this.speaking.onend = this.speaking.onerror = this.speaking.onboundary = null;
      this.speaking = null;
      window.speechSynthesis.cancel();
    }
    this.state("idle");
  }

  speak(text: string, parts: readonly ReadingPart[], rate: number) {
    this.stop();
    const voice = localVoice();
    if (!voice) {
      this.state("error");
      return;
    }
    const play = (index: number) => {
      const part = parts[index];
      if (!part) {
        this.resume = null;
        this.state("idle");
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text.slice(part.start, part.end));
      this.speaking = utterance;
      this.resume = next => this.speak(text, parts.slice(index), next);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = rate;
      utterance.volume = this.volume;
      this.state("playing");
      this.position(part, part.start);
      utterance.onboundary = event => {
        if (this.speaking === utterance) this.position(part, part.start + event.charIndex);
      };
      utterance.onend = () => {
        if (this.speaking !== utterance) return;
        this.speaking = null;
        play(index + 1);
      };
      const failed = () => {
        if (this.speaking !== utterance) return;
        this.speaking = null;
        this.resume = null;
        this.state("error");
      };
      utterance.onerror = failed;
      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        failed();
      }
    };
    play(0);
  }
}
