/// <reference lib="webworker" />
export {};

// At most 120 small background frames or ten recording frames enter this worker. Each bitmap is resized and released
// before the next decode; no camera, YOLO request or React update is involved.
self.onmessage = async (event: MessageEvent<string[]>) => {
  try {
    let canvas: OffscreenCanvas | undefined;
    let context: OffscreenCanvasRenderingContext2D | null = null;
    let sourceWidth = 0;
    let sourceHeight = 0;
    let count = 0;
    let sum: Float32Array | undefined;
    for (const source of event.data) {
      const blob = await (await fetch(source)).blob();
      if (!canvas) {
        const first = await createImageBitmap(blob);
        sourceWidth = first.width;
        sourceHeight = first.height;
        first.close();
        const ratio = Math.min(1, 500 / sourceWidth, 1000 / sourceHeight);
        canvas = new OffscreenCanvas(Math.max(1, Math.round(sourceWidth * ratio)), Math.max(1, Math.round(sourceHeight * ratio)));
        context = canvas.getContext("2d", { alpha: false });
      }
      if (!context || !canvas) throw new Error("Canvas unavailable");
      const bitmap = await createImageBitmap(blob, { resizeWidth: canvas.width, resizeHeight: canvas.height, resizeQuality: "low" });
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      sum ??= new Float32Array(pixels.length);
      for (let i = 0; i < pixels.length; i += 4) {
        sum[i] += pixels[i]; sum[i + 1] += pixels[i + 1]; sum[i + 2] += pixels[i + 2];
      }
      count++;
    }
    if (!canvas || !context || !sum || count === 0) throw new Error("No exposure frames");
    // Round only once; repeated 8-bit alpha blending darkens longer exposures.
    const averaged = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < sum.length; i += 4) {
      averaged.data[i] = sum[i] / count; averaged.data[i + 1] = sum[i + 1] / count;
      averaged.data[i + 2] = sum[i + 2] / count; averaged.data[i + 3] = 255;
    }
    context.putImageData(averaged, 0, 0);
    const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 });
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    self.postMessage({ jpeg: `data:image/jpeg;base64,${btoa(binary)}`, width: canvas.width, height: canvas.height, sourceWidth, sourceHeight });
  } catch {
    self.postMessage({ error: true });
  }
};
