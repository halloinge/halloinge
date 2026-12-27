import mongoose from 'mongoose';
import sharp from 'sharp';
import { z } from 'zod';
import { ApiError, catchAsync, devicesService, usersService } from '@internetderdinge/api';
import { previewBackgroundSchema } from './intakePreviews.schema.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const active = ['queued', 'recording', 'processing'];
export const backgroundCaptureOptions = z.object({
  durationSeconds: z.number().int().min(5).max(600).default(150),
  targetFrames: z.number().int().min(1).max(120).default(30),
}).refine(v => v.durationSeconds >= v.targetFrames, { message: 'At least one second between frames' });
export const backgroundRequestSchema = {
  params: z.object({ patientId: objectId, deviceId: objectId }),
  body: z.object({ requestId: z.string().uuid(), durationSeconds: z.number().int().min(5).max(600), targetFrames: z.number().int().min(1).max(120) })
    .strict().refine(v => v.durationSeconds >= v.targetFrames, { message: 'At least one second between frames' }),
};
export const backgroundParamsSchema = { params: backgroundRequestSchema.params };
export const backgroundCancelSchema = { ...backgroundParamsSchema, body: z.object({ requestId: z.string().uuid() }).strict() };
export const backgroundUpdateSchema = { body: z.object({
  requestId: z.string().uuid(), status: z.enum(['recording', 'processing', 'ready', 'failed']),
  frameCount: z.number().int().min(0).max(120), startedAt: z.string().datetime().optional(),
  problem: z.enum(['camera_unavailable', 'interrupted', 'image_failed']).optional(),
  background: previewBackgroundSchema.optional(),
}).strict().refine(v => (v.status === 'ready') === Boolean(v.background), { message: 'Only ready updates include a background' }) };

const schema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, required: true },
  organization: { type: mongoose.Schema.Types.ObjectId, required: true },
  device: { type: mongoose.Schema.Types.ObjectId, required: true },
  requestId: { type: String, required: true },
  durationSeconds: { type: Number, required: true },
  targetFrames: { type: Number, required: true },
  status: { type: String, required: true },
  frameCount: Number, startedAt: String, expiresAt: { type: Date, required: true }, problem: String,
  backgroundId: String, background: { type: Object, select: false },
}, { timestamps: true });
schema.index({ patient: 1, device: 1 }, { unique: true });
export const IntakeBackground = mongoose.models.IntakeBackground ? mongoose.model<mongoose.InferSchemaType<typeof schema>>('IntakeBackground') : mongoose.model('IntakeBackground', schema);

async function caretakerScope(req: any, res: any) {
  const scope = { patient: req.params.patientId, organization: String(res.locals.appsPatient.organization), device: req.params.deviceId };
  const device: any = await devicesService.getById(scope.device);
  if (!device || device.kind !== 'avatarmediki' || String(device.patient) !== scope.patient || String(device.organization) !== scope.organization)
    throw new ApiError(403, 'Choose an assigned Hallo Inge device');
  return scope;
}
async function deviceScope(res: any) {
  const d = res.locals.device;
  const scope = { patient: String(d?.patient || ''), organization: String(d?.organization || ''), device: String(d?.id || d?._id || '') };
  const patient: any = scope.patient ? await usersService.getById(scope.patient) : null;
  if (!patient || String(patient.organization) !== scope.organization) throw new ApiError(403, 'No assigned patient');
  return scope;
}
function status(entry: any) {
  if (entry && active.includes(entry.status) && Date.now() >= new Date(entry.expiresAt).getTime())
    return { ...entry, status: 'failed', problem: 'expired' };
  return entry;
}
export const getBackgroundStatus = catchAsync(async (req: any, res: any) => {
  const scope = await caretakerScope(req, res);
  res.set('cache-control', 'no-store').json(status(await IntakeBackground.findOne(scope).lean()));
});
export const getBackgroundImage = catchAsync(async (req: any, res: any) => {
  const scope = await caretakerScope(req, res);
  const entry = await IntakeBackground.findOne(scope, { background: 1, backgroundId: 1 }).lean();
  res.set('cache-control', 'no-store').send({ background: entry?.background || null, backgroundId: entry?.backgroundId || null });
});
export const getDeviceBackground = catchAsync(async (_req: any, res: any) => {
  const scope = await deviceScope(res);
  res.set('cache-control', 'no-store').json(status(await IntakeBackground.findOne(scope).lean()));
});
export const getDeviceBackgroundImage = catchAsync(async (_req: any, res: any) => {
  const scope = await deviceScope(res);
  const entry = await IntakeBackground.findOne(scope, { background: 1, backgroundId: 1 }).lean();
  res.set('cache-control', 'no-store').send({ background: entry?.background || null, backgroundId: entry?.backgroundId || null });
});
export const startBackgroundCapture = catchAsync(async (req: any, res: any) => {
  const scope = await caretakerScope(req, res);
  const existing = await IntakeBackground.findOne(scope).lean();
  if (existing?.requestId === req.body.requestId) { res.send(status(existing)); return; }
  if (existing && active.includes(existing.status) && new Date(existing.expiresAt).getTime() > Date.now())
    throw new ApiError(409, 'A background capture is already running');
  try {
    const entry = await IntakeBackground.findOneAndUpdate({ ...scope,
      $or: [{ status: { $nin: active } }, { expiresAt: { $lte: new Date() } }],
    }, { $set: { ...scope, ...req.body, status: 'queued', frameCount: 0,
      expiresAt: new Date(Date.now() + (req.body.durationSeconds + 300) * 1000) },
      $unset: { startedAt: '', problem: '' },
    }, { upsert: true, new: true });
    res.status(201).send(entry);
  } catch (e: any) {
    if (e.code === 11000) throw new ApiError(409, 'A background capture is already running');
    throw e;
  }
});
export const cancelBackgroundCapture = catchAsync(async (req: any, res: any) => {
  const scope = await caretakerScope(req, res);
  const entry = await IntakeBackground.findOneAndUpdate({ ...scope, requestId: req.body.requestId, status: { $in: active } },
    { $set: { status: 'cancelled' } }, { new: true });
  if (!entry) throw new ApiError(409, 'Capture already ended');
  res.send(entry);
});
export const updateBackgroundCapture = catchAsync(async (req: any, res: any) => {
  const scope = await deviceScope(res);
  const { requestId, background, ...progress } = req.body;
  const entry = await IntakeBackground.findOne({ ...scope, requestId }).lean();
  if (!entry) throw new ApiError(409, 'Unknown background capture');
  if (entry.status === 'ready' && progress.status === 'ready') { res.send(entry); return; }
  if (!active.includes(entry.status) || Date.now() >= new Date(entry.expiresAt).getTime())
    throw new ApiError(409, 'Capture ended or expired');
  if (progress.frameCount > entry.targetFrames) throw new ApiError(400, 'Too many frames');
  if (background) {
    if (background.frameCount > progress.frameCount || background.requestedFrameCount !== entry.targetFrames ||
        background.requestedDurationMs !== entry.durationSeconds * 1000 || background.captureId !== requestId)
      throw new ApiError(400, 'Background does not match capture');
    const span = Date.parse(background.lastFrameAt) - Date.parse(background.firstFrameAt);
    if (span < 0 || span > entry.durationSeconds * 1000 + 1000 || Math.abs(span - background.durationMs) > 1)
      throw new ApiError(400, 'Invalid exposure duration');
    const meta = await sharp(Buffer.from(background.jpeg.split(',')[1], 'base64'), { limitInputPixels: 500_000 }).metadata()
      .catch(() => { throw new ApiError(400, 'Invalid JPEG'); });
    if (meta.format !== 'jpeg' || meta.width !== background.width || meta.height !== background.height)
      throw new ApiError(400, 'Invalid background dimensions');
  }
  const updated = await IntakeBackground.findOneAndUpdate({ ...scope, requestId, status: { $in: active }, expiresAt: { $gt: new Date() } },
    { $set: { ...progress, ...(background ? { background, backgroundId: requestId } : {}) } }, { new: true });
  if (!updated) throw new ApiError(409, 'Capture ended');
  res.send(updated);
});
