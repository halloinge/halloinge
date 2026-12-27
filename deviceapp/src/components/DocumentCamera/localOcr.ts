import { createWorker, OEM } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";

// Explicit same-origin paths prevent Tesseract from falling back to its CDN.
export async function readLetter(image: string, signal: AbortSignal) {
  if (!image.startsWith("data:image/jpeg;base64,")) throw new Error("Invalid capture");
  signal.throwIfAborted();

  const ready = createWorker("deu", OEM.LSTM_ONLY, {
    langPath: import.meta.env.DEV ? "/node_modules/@tesseract.js-data/deu/4.0.0_best_int" : "/ocr",
    workerPath,
    corePath,
    workerBlobURL: false,
    cacheMethod: "none",
    // The operation below handles errors. Do not log worker data.
    errorHandler: () => undefined,
  });
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  try {
    const worker = await Promise.race([ready, aborted]);
    signal.throwIfAborted();
    const result = await Promise.race([
      worker.recognize(image, {}, { text: true, blocks: true }),
      aborted,
    ]);
    const paragraphs = result.data.blocks?.flatMap(block =>
      block.paragraphs.map(paragraph => paragraph.text.trim().replace(/\s+/gu, " ")),
    ).filter(Boolean);
    const text = paragraphs?.join("\n") || result.data.text.trim();
    return { text, truncated: text.length > 30000 };
  } finally {
    // Includes cancellation during initialization, before the worker is available.
    void ready.then(worker => worker.terminate()).catch(() => undefined);
  }
}
