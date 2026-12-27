import { z } from 'zod';

const point = z.object({
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(2000),
  confidence: z.number().min(0).max(1),
}).nullable();
const detailPoint = z.object({ x: z.number().min(0).max(1000), y: z.number().min(0).max(2000) });
export const mediaPipeDetailsSchema = z.object({
  version: z.literal(1),
  status: z.enum(['ready', 'unavailable', 'skipped']),
  hands: z.array(z.object({ side: z.enum(['left', 'right', 'unknown']), points: z.array(detailPoint).length(21) })).max(2),
  faces: z.array(z.object({ contours: z.array(z.object({
    kind: z.enum(['lips', 'eyes', 'face']), points: z.array(detailPoint).min(2).max(64),
  })).max(5) })).max(2),
}).refine((value) => value.status === 'ready' || (!value.hands.length && !value.faces.length), { message: 'Unavailable details must not contain geometry' });
function imageSchema(maxWidth: number, maxLength: number) {
  return z.object({
    jpeg: z.string().max(maxLength).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
    width: z.number().int().min(1).max(maxWidth),
    height: z.number().int().min(1).max(2 * maxWidth),
  });
}

export const previewImageSchema = imageSchema(500, 500_000);
const frameImageSchema = imageSchema(1000, 2_000_000);
export const previewBackgroundSchema = z.object({
    captureId: z.string().uuid().optional(),
    requestedDurationMs: z.number().int().min(5000).max(600000).optional(),
    requestedFrameCount: z.number().int().min(1).max(120).optional(),
    ...previewImageSchema.shape,
    frameCount: z.number().int().min(1).max(120),
    durationMs: z.number().int().min(0).max(660000),
    firstFrameAt: z.string().datetime(),
    lastFrameAt: z.string().datetime(),
});

export const intakePreviewsSchema = z.object({
  mode: z.literal('all-frames').optional(),
  runId: z.string().max(150),
  status: z.enum(['ready', 'unavailable']),
  message: z.string().max(1000).optional(),
  background: previewBackgroundSchema.extend(frameImageSchema.shape).optional(),
  frames: z.array(z.object({
    image: frameImageSchema.optional(),
    frameIndex: z.number().int().min(0).max(9999),
    capturedAt: z.string().datetime(),
    detections: z.array(z.object({ keypoints: z.array(point).max(59) })).max(10),
    mediaPipe: mediaPipeDetailsSchema.optional(),
    selectedForDeepAi: z.boolean(),
    selectionReason: z.string().max(1000),
    relevance: z.number().min(0).max(1).nullable(),
    quality: z.number().min(0).max(1).nullable(),
  })).max(2000),
}).refine((value) => value.status !== 'ready' || Boolean(value.background), { message: 'Ready previews require a JPEG background' })
  .refine((value) => value.mode === 'all-frames' || (
    (!value.background || previewImageSchema.safeParse(value.background).success) &&
    value.frames.every(frame => !frame.image || previewImageSchema.safeParse(frame.image).success)
  ), { message: 'High-resolution images require all-frame mode' })
  .refine((value) => value.mode !== 'all-frames' || value.status !== 'ready' ||
    (value.frames.length > 0 && value.frames.every(frame => frame.image)), { message: 'All-frame previews require every JPEG' })
  .refine((value) => {
    const images = (value.background?.jpeg.length || 0) + value.frames.reduce((sum, frame) => sum + (frame.image?.jpeg.length || 0), 0);
    return images <= (value.mode === 'all-frames' ? 20_000_000 : 5_000_000) && JSON.stringify(value).length - images <= 3_000_000;
  }, { message: 'Preview payload exceeds image or metadata budget' });

export const intakePreviewsResponseSchema = z.object({ previews: intakePreviewsSchema.nullable() });
