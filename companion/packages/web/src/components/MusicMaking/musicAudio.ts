import type { MusicInstrumentId, MusicNoteId } from "./musicProtocol";

const NOTE_FREQUENCIES: Record<MusicNoteId, number> = {
  c4: 261.63,
  cSharp4: 277.18,
  d4: 293.66,
  dSharp4: 311.13,
  e4: 329.63,
  f4: 349.23,
  fSharp4: 369.99,
  g4: 392,
  gSharp4: 415.3,
  a4: 440,
  aSharp4: 466.16,
  b4: 493.88,
  c5: 523.25,
};

const DRUM_INDEX: Record<MusicNoteId, number> = {
  c4: 0,
  cSharp4: 0,
  d4: 1,
  dSharp4: 1,
  e4: 2,
  f4: 2,
  fSharp4: 2,
  g4: 3,
  gSharp4: 3,
  a4: 4,
  aSharp4: 4,
  b4: 5,
  c5: 5,
};

type AudioContextWithSinkId = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

function boundedVolume(value: number) {
  return Math.min(1, Math.max(0, value));
}

export class MusicSynth {
  private context: AudioContextWithSinkId | null = null;
  private output: GainNode | null = null;
  private volume = 0.55;
  private sinkId = "";
  private sources = new Set<AudioScheduledSourceNode>();

  setVolume(value: number) {
    this.volume = boundedVolume(value);
    if (this.context && this.output) {
      this.output.gain.setTargetAtTime(
        this.volume,
        this.context.currentTime,
        0.02,
      );
    }
  }

  setSinkId(sinkId: string) {
    this.sinkId = sinkId;
    if (this.context?.setSinkId && sinkId) {
      void this.context.setSinkId(sinkId).catch(() => undefined);
    }
  }

  private async ensureContext() {
    if (!this.context) {
      this.context = new AudioContext() as AudioContextWithSinkId;
      this.output = this.context.createGain();
      this.output.gain.value = this.volume;
      this.output.connect(this.context.destination);
      if (this.context.setSinkId && this.sinkId) {
        await this.context.setSinkId(this.sinkId).catch(() => undefined);
      }
    }

    if (this.context.state === "suspended") {
      await this.context.resume().catch(() => undefined);
    }
    return this.context.state === "running";
  }

  private track(source: AudioScheduledSourceNode) {
    if (this.sources.size >= 32) {
      const oldestSource = this.sources.values().next().value;
      if (oldestSource) {
        try {
          oldestSource.stop();
        } catch {
          // A source that already ended needs no further cleanup.
        }
        this.sources.delete(oldestSource);
      }
    }
    this.sources.add(source);
    source.addEventListener(
      "ended",
      () => {
        this.sources.delete(source);
      },
      { once: true },
    );
  }

  private playTone(
    frequency: number,
    type: OscillatorType,
    duration: number,
    peak: number,
    harmonic = 1,
  ) {
    const context = this.context;
    const output = this.output;
    if (!context || !output) return;

    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency * harmonic, now);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope);
    envelope.connect(output);
    this.track(oscillator);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.03);
  }

  private playNoise(duration: number, filterFrequency: number, peak: number) {
    const context = this.context;
    const output = this.output;
    if (!context || !output) return;

    const frameCount = Math.max(1, Math.round(context.sampleRate * duration));
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = Math.random() * 2 - 1;
    }

    const now = context.currentTime;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = buffer;
    filter.type = "highpass";
    filter.frequency.value = filterFrequency;
    envelope.gain.setValueAtTime(peak, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(output);
    this.track(source);
    source.start(now);
  }

  private playDrum(note: MusicNoteId) {
    const context = this.context;
    const output = this.output;
    if (!context || !output) return;

    const index = DRUM_INDEX[note];
    const now = context.currentTime;
    if (index === 0 || index === 1 || index === 3 || index === 4) {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = index === 1 ? "triangle" : "sine";
      const startFrequency =
        index === 0 ? 135 : index === 1 ? 220 : index === 3 ? 175 : 112;
      const endFrequency =
        index === 0 ? 48 : index === 1 ? 90 : index === 3 ? 72 : 56;
      const duration = index === 0 ? 0.42 : index === 4 ? 0.36 : 0.28;
      oscillator.frequency.setValueAtTime(startFrequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(
        endFrequency,
        now + duration,
      );
      envelope.gain.setValueAtTime(0.7, now);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(envelope);
      envelope.connect(output);
      this.track(oscillator);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.02);
      if (index === 1) this.playNoise(0.13, 1200, 0.22);
      return;
    }

    if (index === 2) {
      this.playNoise(0.12, 4200, 0.28);
    } else {
      this.playNoise(0.55, 5600, 0.22);
    }
  }

  async play(instrument: MusicInstrumentId, note: MusicNoteId) {
    try {
      if (!(await this.ensureContext())) return false;

      const frequency = NOTE_FREQUENCIES[note];
      if (instrument === "piano") {
        this.playTone(frequency, "triangle", 1.25, 0.36);
        this.playTone(frequency, "sine", 0.9, 0.12, 2);
      } else if (instrument === "glockenspiel") {
        this.playTone(frequency * 2, "sine", 1.6, 0.32);
        this.playTone(frequency * 2, "sine", 1.05, 0.12, 2.01);
      } else {
        this.playDrum(note);
      }
      return true;
    } catch {
      return false;
    }
  }

  destroy() {
    this.sources.forEach((source) => {
      try {
        source.stop();
      } catch {
        // A source that already ended needs no further cleanup.
      }
    });
    this.sources.clear();
    if (this.context) void this.context.close().catch(() => undefined);
    this.context = null;
    this.output = null;
  }
}
