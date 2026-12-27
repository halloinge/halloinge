import { addMediaPipeDetails } from "./intakeMediaPipe";
import { longExposureFrames, previewOverlays, type IntakePreviews, type PreviewSelection } from "./intakePreviews";
import type { IntakeFrame } from "./intakeObservation";

type WorkerResult = { jpeg: string; width: number; height: number; sourceWidth: number; sourceHeight: number };
export type SavedBackground = NonNullable<IntakePreviews["background"]>;
export type PreparedBackground = WorkerResult & SavedBackground;

function workerBackground(frames: IntakeFrame[]): Promise<WorkerResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./intakePreview.worker.ts", import.meta.url), { type: "module" });
    const finish = (value?: WorkerResult) => {
      clearTimeout(timeout);
      worker.terminate();
      if (value) resolve(value);
      else reject(new Error("Preview generation failed"));
    };
    const timeout = window.setTimeout(() => finish(), 5_000);
    worker.onmessage = (event) => finish(event.data?.error ? undefined : event.data);
    worker.onerror = () => finish();
    try { worker.postMessage(frames.map((frame) => frame.image)); }
    catch { finish(); }
  });
}

// A single small canvas is the fallback even without Worker/OffscreenCanvas.
// Never store the full-size source in previews or block detection on optional image work.
function encodePreviewFrame(frame: IntakeFrame, maxWidth = 500, maxLength = 500_000): Promise<WorkerResult> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error("Image timeout")); }, 5_000);
    const cleanup = () => {
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
    };
    image.onerror = () => { cleanup(); reject(new Error("Image unavailable")); };
    image.onload = () => {
      cleanup();
      try {
        const sourceWidth = image.naturalWidth;
        const sourceHeight = image.naturalHeight;
        if (!sourceWidth || !sourceHeight) throw new Error("Empty image");
        const ratio = Math.min(1, maxWidth / sourceWidth, (2 * maxWidth) / sourceHeight);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(sourceWidth * ratio));
        canvas.height = Math.max(1, Math.round(sourceHeight * ratio));
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("Canvas unavailable");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let jpeg = canvas.toDataURL("image/jpeg", 0.8);
        // Bound the complete recording, retaining every frame even for long tests.
        while (jpeg.length > maxLength && canvas.width > 1 && canvas.height > 1) {
          canvas.width = Math.max(1, Math.floor(canvas.width * 0.8));
          canvas.height = Math.max(1, Math.floor(canvas.height * 0.8));
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          jpeg = canvas.toDataURL("image/jpeg", 0.7);
        }
        if (jpeg.length > maxLength) throw new Error("JPEG exceeds frame budget");
        if (!jpeg.startsWith("data:image/jpeg;base64,")) throw new Error("JPEG unavailable");
        resolve({ jpeg, width: canvas.width, height: canvas.height, sourceWidth, sourceHeight });
      } catch (error) { reject(error); }
    };
    image.src = frame.image;
  });
}

// This promise never rejects and can safely run in parallel with the analysis.
export async function prepareIntakeBackground(frames: IntakeFrame[], options: { allFrames?: boolean; saved?: SavedBackground } = {}): Promise<PreparedBackground | undefined> {
  const last = frames.at(-1);
  if (!last) return undefined;
  // Reuse a manually captured background, but scale pose coordinates against
  // the current camera frame (recording resolution can change between runs).
  if (options.saved) {
    try {
      const current = await encodePreviewFrame(last);
      const saved = options.saved;
      if (Math.abs(current.width / current.height - saved.width / saved.height) < 0.02)
        return { ...saved, sourceWidth: current.sourceWidth, sourceHeight: current.sourceHeight };
    } catch { /* Keep the normal last-image fallback below. */ }
  }
  let exposure = options.allFrames ? frames.slice(0, 120) : longExposureFrames(frames);
  try {
    let result: WorkerResult;
    try {
      if (!exposure.length || typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined")
        throw new Error("Worker unavailable");
      result = await workerBackground(exposure);
    } catch {
      exposure = [last];
      result = await encodePreviewFrame(last);
    }
    return { ...result, frameCount: exposure.length,
      durationMs: Math.max(0, Date.parse(exposure.at(-1)!.capturedAt) - Date.parse(exposure[0].capturedAt)),
      firstFrameAt: exposure[0].capturedAt, lastFrameAt: exposure.at(-1)!.capturedAt };
  } catch { return undefined; }
}

export async function generateIntakePreviews(input: {
  runId: string;
  frames: IntakeFrame[];
  analysis: Parameters<typeof previewOverlays>[0]["analysis"];
  selections: PreviewSelection[];
  background?: Promise<PreparedBackground | undefined>;
  saveAllFrames?: boolean;
  enableMediaPipe?: boolean;
  mediaPipeAllFrames?: boolean;
  shouldContinue?: () => boolean;
}): Promise<IntakePreviews> {
  if (input.saveAllFrames) {
    const previews: IntakePreviews = { runId: input.runId, mode: "all-frames", status: "ready", frames: [] };
    const maxLength = Math.min(2_000_000, Math.floor(20_000_000 / (input.frames.length + 1)));
    try {
      for (const [frameIndex, frame] of input.frames.entries()) {
        if (input.shouldContinue?.() === false) throw new Error("Cancelled");
        const { sourceWidth, sourceHeight, ...image } = await encodePreviewFrame(frame, 1000, maxLength);
        const selection = input.selections.find(item => item.frameIndex === frameIndex);
        const [overlay] = previewOverlays({ frames: [frame], analysis: [input.analysis[frameIndex]],
          selections: selection ? [{ ...selection, frameIndex: 0 }] : [], ...image, sourceWidth, sourceHeight });
        previews.frames.push({ ...overlay, frameIndex, image });
        previews.background ??= { ...image, frameCount: 1, durationMs: 0,
          firstFrameAt: frame.capturedAt, lastFrameAt: frame.capturedAt };
        // Yield between JPEG encodes so camera controls and conversation remain responsive.
        await new Promise<void>(resolve => window.setTimeout(resolve, 0));
      }
      if (!previews.background) throw new Error("No frames");
      return input.enableMediaPipe ? addMediaPipeDetails(previews, input.frames, input.selections,
        { allFrames: input.mediaPipeAllFrames, shouldContinue: input.shouldContinue }) : previews;
    } catch {
      return { runId: input.runId, mode: "all-frames", status: "unavailable", frames: [],
        message: "Die Einzelbilder konnten nicht vollständig gespeichert werden oder die Verarbeitung wurde abgebrochen." };
    }
  }
  const result = await (input.background ?? prepareIntakeBackground(input.frames));
  if (!result) return { runId: input.runId, status: "unavailable",
    message: "Kein lesbares Kamerabild für die Vorschau verfügbar.", frames: [] };
  const { sourceWidth, sourceHeight, ...background } = result;
  const previews: IntakePreviews = {
    runId: input.runId, status: "ready", background,
    frames: previewOverlays({ ...input, ...background, sourceWidth, sourceHeight }),
  };
  return input.enableMediaPipe ? addMediaPipeDetails(previews, input.frames, input.selections, { allFrames: input.mediaPipeAllFrames, shouldContinue: input.shouldContinue }) : previews;
}
