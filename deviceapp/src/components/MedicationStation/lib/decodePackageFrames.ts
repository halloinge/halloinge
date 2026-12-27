import type { PackageCode } from "./packageEvidence";

/** Keep WASM decoding off the camera/tracking thread. No network image upload. */
export function decodePackageFrames(
  pixels: ImageData[],
  signal: AbortSignal
): Promise<PackageCode[]> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("ABORTED"));
      return;
    }
    const worker = new Worker(
      new URL("./packageCodeWorker.ts", import.meta.url),
      { type: "module" }
    );
    const finish = (codes?: PackageCode[]) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();
      if (codes) resolve(codes);
      else reject(new Error("CODE_READER_UNAVAILABLE"));
    };
    const abort = () => finish();
    const timer = setTimeout(abort, 15000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => finish();
    worker.onmessage = (event: MessageEvent<{ codes?: PackageCode[] }>) =>
      finish(event.data.codes);
    worker.postMessage(
      pixels,
      pixels.map((p) => p.data.buffer)
    );
  });
}
