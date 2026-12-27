import type { Model } from "vosk-browser";

const archive = "/captions/vosk-model-small-de-0.15.tar.gz";
const installed = "inge.caption-model.de.0.15";

// This is a download hint only. Each new call still requires explicit activation.
export function needsDownloadNotice() {
  try { return localStorage.getItem(installed) !== "ready"; }
  catch { return true; }
}

export function startGermanCaptions(
  track: MediaStreamTrack,
  ready: () => boolean,
  text: (value: string) => void,
  fail: () => void,
) {
  // Start the audio context in the button gesture. Never open a microphone or
  // connect a second copy of the call to the speakers.
  const context = new AudioContext({ sampleRate: 16_000 });
  let model: Model | undefined;
  let input: AudioWorkletNode | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let closed = false;
  const failed = () => { if (!closed) fail(); };
  const timer = window.setTimeout(failed, 120_000);
  const close = () => {
    if (closed) return;
    closed = true;
    window.clearTimeout(timer);
    source?.disconnect();
    input?.disconnect();
    input?.port.close();
    void context.close().catch(() => undefined);
    model?.terminate();
  };

  function listen() {
    if (closed || !model) return;
    try {
      if (track.readyState !== "live" || !model.ready) return failed();
      const recognizer = new model.KaldiRecognizer(context.sampleRate);
      recognizer.on("error", failed);
      recognizer.on("partialresult", message => {
        if (!closed && message.event === "partialresult" && message.result.partial) text(message.result.partial);
      });
      recognizer.on("result", message => {
        if (!closed && message.event === "result" && message.result.text) text(message.result.text);
      });
      input = new AudioWorkletNode(context, "caption-input", {
        numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit",
      });
      input.onprocessorerror = failed;
      input.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (closed) return;
        try { recognizer.acceptWaveformFloat(data, context.sampleRate); }
        catch { failed(); }
      };
      source = context.createMediaStreamSource(new MediaStream([track]));
      window.clearTimeout(timer);
      if (!ready()) return close();
      source.connect(input);
      try { localStorage.setItem(installed, "ready"); } catch { /* Optional hint. */ }
    } catch { failed(); }
  }

  void Promise.all([
    import("vosk-browser"),
    context.audioWorklet.addModule("/captions/pcm-v1.js"),
    context.resume(),
  ]).then(([vosk]) => {
    if (closed) return;
    model = new vosk.Model(new URL(archive, window.location.href).href, -1);
    model.on("error", failed);
    model.on("load", listen);
  }).catch(failed);
  return close;
}
