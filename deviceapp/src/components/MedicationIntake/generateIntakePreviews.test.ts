import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { generateIntakePreviews, prepareIntakeBackground } from "./generateIntakePreviews";

const frames = [0, 700, 1800].map((ms) => ({ image: `data:image/jpeg;base64,${ms}`, capturedAt: new Date(1_800_000_000_000 + ms).toISOString() }));
const jpeg = "data:image/jpeg;base64,YWJj";
function globals(t: TestContext, values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => { if (original) Object.defineProperty(globalThis, key, original); else Reflect.deleteProperty(globalThis, key); });
  }
}
function fallbackBrowser(t: TestContext, fail = false, source = { width: 1000, height: 600 }) {
  const drawn: string[] = [];
  class TestImage {
    naturalWidth = source.width; naturalHeight = source.height;
    onload?: () => void; onerror?: () => void;
    set src(value: string) { drawn.push(value); queueMicrotask(() => fail ? this.onerror?.() : this.onload?.()); }
  }
  globals(t, { window: { setTimeout }, Worker: undefined, OffscreenCanvas: undefined, Image: TestImage,
    document: { createElement: () => ({ width: 0, height: 0,
      getContext: () => ({ drawImage() {} }), toDataURL: () => jpeg }) } });
  return drawn;
}
test("short, gapped capture generates a background without waiting for 30 frames", async (t) => {
  let sent = 0;
  class TestWorker {
    onmessage?: (event: { data: unknown }) => void;
    postMessage(images: string[]) { sent = images.length; queueMicrotask(() => this.onmessage?.({ data: { jpeg, width: 500, height: 300, sourceWidth: 1000, sourceHeight: 600 } })); }
    terminate() {}
  }
  globals(t, { window: { setTimeout }, Worker: TestWorker, OffscreenCanvas: class {} });
  const background = prepareIntakeBackground(frames);
  assert.equal(sent, 3, "work starts immediately, before awaiting analysis");
  const previews = await generateIntakePreviews({ runId: "run", frames, background, analysis: [], selections: [{ frameIndex: 2, relevance: 1, quality: 1, selectionReason: "Evidenz" }] });
  assert.equal(previews.status, "ready");
  assert.equal(previews.background?.frameCount, 3);
  assert.equal(previews.background?.durationMs, 1800);
  assert.equal(previews.frames[2].selectedForDeepAi, true);
});
test("without worker support the last image is resized to JPEG", async (t) => {
  const drawn = fallbackBrowser(t);
  const result = await prepareIntakeBackground(frames);
  assert.deepEqual(drawn, [frames[2].image]);
  assert.equal(result?.frameCount, 1);
  assert.equal(result?.durationMs, 0);
  assert.equal(result?.firstFrameAt, frames[2].capturedAt);
  assert.equal(result?.width, 500);
  assert.equal(result?.height, 300);
  assert.equal(result?.jpeg, jpeg);
});
test("worker failure also falls back to the last image", async (t) => {
  const drawn = fallbackBrowser(t);
  class BrokenWorker {
    onerror?: () => void;
    postMessage() { queueMicrotask(() => this.onerror?.()); }
    terminate() {}
  }
  globals(t, { Worker: BrokenWorker, OffscreenCanvas: class {} });
  assert.equal((await prepareIntakeBackground(frames))?.frameCount, 1);
  assert.deepEqual(drawn, [frames[2].image]);
});
test("no camera image or an unreadable last image remains unavailable without rejecting", async (t) => {
  fallbackBrowser(t, true);
  assert.equal(await prepareIntakeBackground([]), undefined);
  const result = await generateIntakePreviews({ runId: "run", frames, analysis: [], selections: [] });
  assert.equal(result.status, "unavailable");
});
test("a stalled worker is terminated and replaced by the last image", async (t) => {
  fallbackBrowser(t);
  let terminated = false;
  class StalledWorker { postMessage() {} terminate() { terminated = true; } }
  globals(t, { Worker: StalledWorker, OffscreenCanvas: class {}, window: {
    setTimeout: (callback: () => void, ms: number) => { assert.equal(ms, 5000); return setTimeout(callback, 0); },
  } });
  assert.equal((await prepareIntakeBackground(frames))?.frameCount, 1);
  assert.equal(terminated, true);
});

test("manual exposure keeps all 30 five-second samples instead of selecting the last five seconds", async (t) => {
  const captured = Array.from({ length: 30 }, (_, i) => ({ image: `jpeg-${i}`, capturedAt: new Date((i + 1) * 5000).toISOString() }));
  let sent = 0;
  class TestWorker {
    onmessage?: (event: { data: unknown }) => void;
    postMessage(images: string[]) { sent = images.length; queueMicrotask(() => this.onmessage?.({ data: { jpeg, width: 500, height: 300, sourceWidth: 500, sourceHeight: 300 } })); }
    terminate() {}
  }
  globals(t, { window: { setTimeout }, Worker: TestWorker, OffscreenCanvas: class {} });
  const result = await prepareIntakeBackground(captured, { allFrames: true });
  assert.equal(sent, 30); assert.equal(result?.frameCount, 30); assert.equal(result?.durationMs, 145000);
});
test("saved backgrounds retain the image but use current frame dimensions for YOLO coordinates", async (t) => {
  fallbackBrowser(t);
  const saved = { jpeg: "saved-jpeg", width: 500, height: 300, frameCount: 30, durationMs: 145000,
    firstFrameAt: new Date(5000).toISOString(), lastFrameAt: new Date(150000).toISOString(),
    captureId: "ccbdd41c-27d6-4aa4-9482-e2a84dd0b286", requestedDurationMs: 150000, requestedFrameCount: 30 };
  const result = await prepareIntakeBackground(frames, { saved });
  assert.equal(result?.jpeg, saved.jpeg); assert.equal(result?.sourceWidth, 1000); assert.equal(result?.sourceHeight, 600);
  const preview = await generateIntakePreviews({ runId: "run", frames, selections: [], background: Promise.resolve(result),
    analysis: [{ detections: [{ class_name: "person", keypoints: [{ x: 800, y: 400, confidence: 1 }] }] }] });
  assert.deepEqual(preview.frames[0].detections[0].keypoints[0], { x: 400, y: 200, confidence: 1 });
  assert.equal(preview.background?.captureId, saved.captureId);
  const mismatch = await prepareIntakeBackground(frames, { saved: { ...saved, height: 800 } });
  assert.equal(mismatch?.jpeg, jpeg); assert.equal(mismatch?.captureId, undefined);
});

test("all-frame mode saves every JPEG instead of a saved exposure and preserves evidence indices", async (t) => {
  const drawn = fallbackBrowser(t, false, { width: 1600, height: 960 });
  const result = await generateIntakePreviews({ runId: "frames", frames, saveAllFrames: true,
    background: Promise.resolve(undefined), selections: [{ frameIndex: 2, relevance: 1, quality: 0.9 }],
    analysis: frames.map(() => ({ detections: [{ class_name: "person", keypoints: [{ x: 1280, y: 640, confidence: 1 }] }] })) });
  assert.equal(result.mode, "all-frames");
  assert.equal(result.status, "ready");
  assert.deepEqual(drawn, frames.map(frame => frame.image));
  assert.equal(result.frames.length, frames.length);
  result.frames.forEach((frame, index) => {
    assert.deepEqual(frame.image, { jpeg, width: 1000, height: 600 });
    assert.equal(frame.frameIndex, index);
    assert.equal(frame.capturedAt, frames[index].capturedAt);
    assert.equal(frame.selectedForDeepAi, index === 2);
    assert.deepEqual(frame.detections[0].keypoints[0], { x: 800, y: 400, confidence: 1 });
  });
});

test("all-frame generation reports cancellation and unreadable images without rejecting", async (t) => {
  fallbackBrowser(t, true);
  for (const shouldContinue of [undefined, () => false]) {
    const result = await generateIntakePreviews({ runId: "run", frames, saveAllFrames: true,
      selections: [], analysis: [], shouldContinue });
    assert.equal(result.status, "unavailable");
    assert.equal(result.frames.length, 0);
  }
});

test("many large JPEGs are reduced to the recording budget without dropping frames", async (t) => {
  fallbackBrowser(t);
  globals(t, { document: { createElement: () => ({ width: 0, height: 0,
    getContext: () => ({ drawImage() {} }),
    toDataURL() { return "data:image/jpeg;base64," + "A".repeat(this.width * this.height * 3); },
  }) } });
  const many = Array.from({ length: 40 }, (_, i) => ({ ...frames[0], capturedAt: new Date(i * 500).toISOString() }));
  const result = await generateIntakePreviews({ runId: "many", frames: many, saveAllFrames: true, selections: [], analysis: [] });
  assert.equal(result.frames.length, 40);
  assert.ok(result.frames.every(frame => frame.image!.width < 1000));
  assert.ok(result.frames.reduce((sum, frame) => sum + frame.image!.jpeg.length, result.background!.jpeg.length) <= 20_000_000);
});
