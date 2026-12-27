import { audioLevel } from "../../lib/audioDevices";

/** Measure local input only. Never connect to a speaker or record samples. */
export function practiceMeter(stream: MediaStream, report: (level: number | null) => void) {
  const track = stream.getAudioTracks().find(item => item.readyState === "live");
  if (!track || typeof AudioContext === "undefined") {
    report(null);
    return;
  }
  let context: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const close = () => {
    clearInterval(timer);
    source?.disconnect();
    void context?.close().catch(() => {});
    context = undefined;
    source = undefined;
  };
  try {
    context = new AudioContext();
    source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    source.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    if (context.state === "suspended") void context.resume().catch(() => {});
    timer = setInterval(() => {
      if (track.readyState !== "live") {
        report(null);
        close();
        return;
      }
      if (context?.state !== "running" || !track.enabled || track.muted) {
        report(null);
        return;
      }
      analyser.getFloatTimeDomainData(data);
      report(audioLevel(data));
    }, 120);
    return close;
  } catch {
    close();
    report(null);
  }
}
