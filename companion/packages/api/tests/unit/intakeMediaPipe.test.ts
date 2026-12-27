import { expect, test, vi } from 'vitest';
import { addMediaPipeDetails, detailFrameIndices, scaleMediaPipe } from '../../../../../deviceapp/src/components/MedicationIntake/intakeMediaPipe';
import { mediaPipeDetailsSchema, intakePreviewsSchema } from '../../src/devices/intakePreviews.schema';
import { intakeDetectionSchema } from '../../src/apps/apps.schemas';

const hand = { side: 'left', points: Array.from({ length: 21 }, (_, i) => ({ x: i / 25, y: 0.5 })) };
const details = { version: 1, status: 'ready', hands: [hand], faces: [] };
const frames = Array.from({ length: 60 }, (_, i) => ({ image: 'data:image/jpeg;base64,YQ==', capturedAt: new Date(i * 1000).toISOString() }));
const previews: any = { runId: 'run', status: 'ready', background: { jpeg: 'data:image/jpeg;base64,YQ==', width: 500, height: 300, frameCount: 1, durationMs: 0, firstFrameAt: frames[0].capturedAt, lastFrameAt: frames[0].capturedAt },
  frames: frames.map((f, frameIndex) => ({ capturedAt: f.capturedAt, frameIndex, detections: [], selectedForDeepAi: false, selectionReason: '', relevance: null, quality: null })) };

test('defaults off and preserves explicit MediaPipe opt-in', () => {
  expect(intakeDetectionSchema.parse({ enabled: true }).enableMediaPipe).toBe(false);
  expect(intakeDetectionSchema.parse({ enabled: true, enableMediaPipe: true }).enableMediaPipe).toBe(true);
});
test('bounds work to unique frames and retains DeepAI evidence', () => {
  const indices = detailFrameIndices(120, [{ frameIndex: 119, relevance: 1, quality: 1 }, { frameIndex: 1, relevance: 1, quality: 1 }]);
  expect(indices).toHaveLength(30); expect(new Set(indices).size).toBe(30);
  expect(indices).toContain(119); expect(indices).toContain(1);
  expect(detailFrameIndices(0, [])).toEqual([]);
  expect(detailFrameIndices(2, [])).toEqual([0, 1]);
});
test('scales normalized detail coordinates once and validates the stored contract', () => {
  const scaled = scaleMediaPipe(details, 500, 300);
  expect(scaled.hands[0].points[1]).toEqual({ x: 20, y: 150 });
  expect(mediaPipeDetailsSchema.parse(scaled)).toEqual(scaled);
  expect(() => scaleMediaPipe({ ...details, hands: [{ ...hand, points: [{ x: Infinity, y: 0 }] }] }, 500, 300)).toThrow();
  expect(() => mediaPipeDetailsSchema.parse({ ...scaled, status: 'skipped' })).toThrow();
  expect(intakePreviewsSchema.parse(previews).frames[0].mediaPipe).toBeUndefined();
});
test('requests sequentially, keeps the original frames intact and marks unprocessed frames', async () => {
  const request = vi.fn(async () => ({ ok: true, json: async () => details })) as any;
  const result = await addMediaPipeDetails(previews, frames, [], { fetch: request });
  expect(request).toHaveBeenCalledTimes(30);
  expect(result.frames.filter(f => f.mediaPipe?.status === 'ready')).toHaveLength(30);
  expect(result.frames.filter(f => f.mediaPipe?.status === 'skipped')).toHaveLength(30);
  expect(previews.frames[0].mediaPipe).toBeUndefined();
  expect(intakePreviewsSchema.parse(result).frames[0].mediaPipe?.hands[0].points).toHaveLength(21);
});
test('stops after repeated errors, deadline, or cancellation without losing body previews', async () => {
  const request = vi.fn(async () => ({ ok: false })) as any;
  const result = await addMediaPipeDetails(previews, frames, [], { fetch: request });
  expect(request).toHaveBeenCalledTimes(2);
  expect(result.status).toBe('ready'); expect(result.frames[0].mediaPipe?.status).toBe('unavailable');
  request.mockClear();
  await addMediaPipeDetails(previews, frames, [], { fetch: request, budgetMs: 0 });
  await addMediaPipeDetails(previews, frames, [], { fetch: request, shouldContinue: () => false });
  expect(request).not.toHaveBeenCalled();
});
test('aborts a hung request when the time budget expires', async () => {
  vi.useFakeTimers();
  try {
    const request = vi.fn((_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('aborted'))))) as any;
    const pending = addMediaPipeDetails(previews, frames, [], { fetch: request, budgetMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);
    const result = await pending;
    expect(request).toHaveBeenCalledTimes(1); expect(result.frames[0].mediaPipe?.status).toBe('unavailable');
  } finally { vi.useRealTimers(); }
});

test('all-frame opt-in processes every preview beyond 30 frames and 45 seconds, sequentially', async () => {
  let time = 0, active = 0, maxActive = 0;
  const request = vi.fn(async () => {
    active++; maxActive = Math.max(maxActive, active);
    await Promise.resolve(); time += 2000; active--;
    return { ok: true, json: async () => details };
  }) as any;
  const result = await addMediaPipeDetails(previews, frames, [], { allFrames: true, fetch: request, now: () => time });
  expect(request).toHaveBeenCalledTimes(60);
  expect(maxActive).toBe(1);
  expect(result.frames.every(f => f.mediaPipe?.status === 'ready')).toBe(true);
  expect(intakeDetectionSchema.parse({ enabled: true }).mediaPipeAllFrames).toBe(false);
  expect(intakeDetectionSchema.parse({ enabled: true, mediaPipeAllFrames: true }).mediaPipeAllFrames).toBe(true);
});

test('all-frame mode still respects cancellation and service failure protection', async () => {
  let allowed = true;
  const request = vi.fn(async () => { allowed = false; return { ok: true, json: async () => details }; }) as any;
  const result = await addMediaPipeDetails(previews, frames, [], { allFrames: true, fetch: request, shouldContinue: () => allowed });
  expect(request).toHaveBeenCalledTimes(1);
  expect(result.frames[1].mediaPipe?.status).toBe('skipped');
  const failing = vi.fn(async () => ({ ok: false })) as any;
  await addMediaPipeDetails(previews, frames, [], { allFrames: true, fetch: failing });
  expect(failing).toHaveBeenCalledTimes(2);
});

test('all-frame storage defaults off, requires every JPEG, and scales details to each image', async () => {
  expect(intakeDetectionSchema.parse({ enabled: true }).saveAllFrames).toBe(false);
  expect(intakeDetectionSchema.parse({ enabled: true, saveAllFrames: true }).saveAllFrames).toBe(true);
  const captured = { ...previews, mode: 'all-frames', frames: previews.frames.map((frame: any) => ({ ...frame,
    image: { jpeg: 'data:image/jpeg;base64,YQ==', width: 320, height: 192 } })) };
  expect(intakePreviewsSchema.safeParse(captured).success).toBe(true);
  expect(intakePreviewsSchema.safeParse({ ...previews, mode: 'all-frames' }).success).toBe(false);
  const request = vi.fn(async () => ({ ok: true, json: async () => details })) as any;
  const result = await addMediaPipeDetails(captured, frames, [], { fetch: request });
  expect(result.frames[0].mediaPipe?.hands[0].points[1]).toEqual({ x: 12.8, y: 96 });
  expect(intakePreviewsSchema.safeParse(result).success).toBe(true);
});
