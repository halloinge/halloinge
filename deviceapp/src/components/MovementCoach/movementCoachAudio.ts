type AudioSettings = {
  backgroundBeatEnabled: boolean;
  successSoundEnabled: boolean;
};

// A light, snappy 96 BPM pulse and a short major arpeggio, synthesized offline.
export class MovementCoachAudio {
  private context: AudioContext | null = null;
  private beatOutput: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0;
  private step = 0;
  private running = false;
  private speaking = false;
  private settings: AudioSettings = {
    backgroundBeatEnabled: true,
    successSoundEnabled: true,
  };
  private beatSources = new Set<OscillatorNode>();
  private successSources = new Set<OscillatorNode>();

  configure(settings: AudioSettings) {
    this.settings = settings;
    if (!settings.backgroundBeatEnabled) this.stopBeat();
    else if (this.running) this.startBeat();
    if (!settings.successSoundEnabled) this.stopSources(this.successSources);
  }

  // Called synchronously from Start/Continue so browsers can unlock audio.
  unlock() {
    if (!this.settings.backgroundBeatEnabled && !this.settings.successSoundEnabled) return;
    try {
      if (!this.context || this.context.state === "closed") {
        this.context = new AudioContext();
        this.beatOutput = this.context.createGain();
        this.beatOutput.gain.value = 0.14;
        this.beatOutput.connect(this.context.destination);
      }
      void this.context.resume().catch(() => undefined);
    } catch {
      // Audio support is optional; the exercise remains usable without it.
    }
  }

  setRunning(running: boolean) {
    this.running = running;
    if (running && this.settings.backgroundBeatEnabled) this.startBeat();
    else this.stopBeat();
  }

  setSpeaking(speaking: boolean) {
    this.speaking = speaking;
  }

  success(completed: boolean) {
    const context = this.context;
    if (!this.settings.successSoundEnabled || context?.state !== "running") return;
    this.stopSources(this.successSources);
    const notes = completed ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    notes.forEach((frequency, index) => {
      this.tone(frequency, context.currentTime + index * 0.12,
        completed ? 0.42 : 0.28, 0.1, context.destination, this.successSources);
    });
  }

  stop() {
    this.setRunning(false);
    this.stopSources(this.successSources);
  }

  dispose() {
    this.stop();
    const context = this.context;
    this.context = null;
    this.beatOutput = null;
    if (context && context.state !== "closed") void context.close().catch(() => undefined);
  }

  private startBeat() {
    if (this.timer !== null || !this.context) return;
    this.nextBeat = this.context.currentTime + 0.03;
    this.step = 0;
    const schedule = () => {
      const context = this.context;
      const output = this.beatOutput;
      if (!context || !output || context.state !== "running") return;
      output.gain.setTargetAtTime(this.speaking ? 0.035 : 0.14,
        context.currentTime, 0.08);
      // Never catch up missed beats after a suspended/backgrounded browser.
      if (this.nextBeat < context.currentTime) this.nextBeat = context.currentTime + 0.03;
      while (this.nextBeat < context.currentTime + 0.12) {
        this.tone(this.step % 2 === 0 ? 130.81 : 196,
          this.nextBeat, 0.12, 0.6, output, this.beatSources);
        this.nextBeat += 60 / 96;
        this.step += 1;
      }
    };
    schedule();
    this.timer = setInterval(schedule, 40);
  }

  private stopBeat() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.stopSources(this.beatSources);
  }

  private stopSources(sources: Set<OscillatorNode>) {
    for (const source of sources) {
      try { source.stop(); } catch { /* Already ended. */ }
      source.disconnect();
    }
    sources.clear();
  }

  private tone(frequency: number, at: number, duration: number, volume: number,
    output: AudioNode, sources: Set<OscillatorNode>) {
    const context = this.context;
    if (!context) return;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(volume, at + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(envelope);
    envelope.connect(output);
    sources.add(oscillator);
    oscillator.onended = () => {
      sources.delete(oscillator);
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  }
}
