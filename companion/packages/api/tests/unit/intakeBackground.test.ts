import { beforeEach, expect, test, vi } from 'vitest';
import sharp from 'sharp';
const mocks = vi.hoisted(() => ({ device: vi.fn(), user: vi.fn() }));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class extends Error { constructor(public statusCode: number, message: string) { super(message); } },
  catchAsync: (fn: any) => (req: any, res: any, next: any) => Promise.resolve(fn(req, res)).catch(next),
  devicesService: { getById: mocks.device }, usersService: { getById: mocks.user },
}));
import { IntakeBackground, backgroundRequestSchema, backgroundUpdateSchema, startBackgroundCapture, updateBackgroundCapture,
  getDeviceBackground, cancelBackgroundCapture } from '../../src/devices/intakeBackground';
import { BackgroundCaptureSession } from '../../../../../deviceapp/src/components/MedicationIntake/backgroundCapture';
const patient = '65a63cfdc48687aa35b8a97e', organization = '65a63cfdc48687aa35b8a97f', deviceId = '65a63cfdc48687aa35b8a970';
const requestId = 'ccbdd41c-27d6-4aa4-9482-e2a84dd0b286';
const request = { requestId, status: 'queued', durationSeconds: 150, targetFrames: 30, frameCount: 0, expiresAt: new Date(Date.now() + 600000).toISOString() };
const find = (entry: any) => vi.spyOn(IntakeBackground, 'findOne').mockReturnValue({ lean: async () => entry } as any);
async function invoke(handler: any, body = {}) {
  const res: any = { locals: { appsPatient: { organization }, device: { patient, organization, id: deviceId } },
    send: vi.fn(), json: vi.fn(), status: vi.fn(), set: vi.fn() };
  res.status.mockReturnValue(res); res.set.mockReturnValue(res);
  const next = vi.fn(); await handler({ params: { patientId: patient, deviceId }, body }, res, next);
  return { res, error: next.mock.calls[0]?.[0] };
}
beforeEach(() => { vi.restoreAllMocks(); mocks.user.mockResolvedValue({ organization }); mocks.device.mockResolvedValue({ patient, organization, kind: 'avatarmediki' }); });
test('validates configurable duration, frame count and a minimum one-second interval', () => {
  expect(backgroundRequestSchema.body.parse({ requestId, durationSeconds: 150, targetFrames: 30 }).targetFrames).toBe(30);
  for (const [durationSeconds, targetFrames] of [[4, 1], [601, 30], [150, 121], [5, 6], [150, 0]])
    expect(backgroundRequestSchema.body.safeParse({ requestId, durationSeconds, targetFrames }).success).toBe(false);
  expect(backgroundUpdateSchema.body.safeParse({ requestId, status: 'ready', frameCount: 30 }).success).toBe(false);
});
test('samples exactly 30 times at five-second intervals over 150 seconds', () => {
  const run = new BackgroundCaptureSession(request, 0), capture = vi.fn(() => 'jpeg');
  for (let t = 0; t <= 150000; t += 250) expect(run.tick(t, capture)).toBe(t === 150000);
  expect(capture).toHaveBeenCalledTimes(30);
  expect(run.frames.map(f => Date.parse(f.capturedAt))).toEqual(Array.from({ length: 30 }, (_, i) => (i + 1) * 5000));
});
test('skips missed sampling slots without bursting or filling gaps with fake frames', () => {
  const run = new BackgroundCaptureSession(request, 0), capture = vi.fn(() => 'jpeg');
  run.tick(5000, capture); run.tick(30000, capture); run.tick(30010, capture);
  expect(capture).toHaveBeenCalledTimes(2);
  run.tick(35000, () => null); expect(run.frames).toHaveLength(2);
  expect(run.tick(180000, capture)).toBe(true); expect(capture).toHaveBeenCalledTimes(2);
});
test('rejects cross-patient device selection and invalid device patient scope', async () => {
  mocks.device.mockResolvedValue({ patient: 'other', organization, kind: 'avatarmediki' });
  expect((await invoke(startBackgroundCapture, request)).error?.statusCode).toBe(403);
  mocks.user.mockResolvedValue({ organization: 'other' });
  expect((await invoke(getDeviceBackground)).error?.statusCode).toBe(403);
});
test('starting a new capture preserves the previous JPEG and rejects concurrent captures', async () => {
  find({ ...request, requestId: 'old', status: 'ready', backgroundId: 'old' });
  const update = vi.spyOn(IntakeBackground, 'findOneAndUpdate').mockResolvedValue(request as any);
  expect((await invoke(startBackgroundCapture, { requestId, durationSeconds: 150, targetFrames: 30 })).error).toBeUndefined();
  const change: any = update.mock.calls[0][1];
  expect(change.$set.background).toBeUndefined(); expect(change.$unset.background).toBeUndefined();
  expect(update.mock.calls[0][0]).toMatchObject({ patient, device: deviceId, organization });
  vi.mocked(IntakeBackground.findOne).mockReturnValue({ lean: async () => ({ ...request, requestId: 'other' }) } as any);
  expect((await invoke(startBackgroundCapture, request)).error?.statusCode).toBe(409);
});
test('retries of the same start request are idempotent', async () => {
  find(request); const update = vi.spyOn(IntakeBackground, 'findOneAndUpdate');
  expect((await invoke(startBackgroundCapture, request)).error).toBeUndefined(); expect(update).not.toHaveBeenCalled();
});
test('late uploads cannot replace a cancelled capture', async () => {
  find({ ...request, status: 'cancelled' }); const update = vi.spyOn(IntakeBackground, 'findOneAndUpdate');
  expect((await invoke(updateBackgroundCapture, { requestId, status: 'processing', frameCount: 30 })).error?.statusCode).toBe(409);
  expect(update).not.toHaveBeenCalled();
});
test('validates the actual JPEG and capture metadata before replacing a background', async () => {
  find(request); const update = vi.spyOn(IntakeBackground, 'findOneAndUpdate').mockResolvedValue({ ...request, status: 'ready' } as any);
  const bytes = await sharp({ create: { width: 500, height: 300, channels: 3, background: '#808080' } }).jpeg().toBuffer();
  const background = { jpeg: `data:image/jpeg;base64,${bytes.toString('base64')}`, width: 500, height: 300, frameCount: 30, durationMs: 145000,
    firstFrameAt: new Date(5000).toISOString(), lastFrameAt: new Date(150000).toISOString(), captureId: requestId, requestedDurationMs: 150000, requestedFrameCount: 30 };
  const body = { requestId, status: 'ready', frameCount: 30, background };
  expect(backgroundUpdateSchema.body.safeParse(body).success).toBe(true);
  expect((await invoke(updateBackgroundCapture, body)).error).toBeUndefined();
  expect(update.mock.calls[0][1]).toMatchObject({ $set: { backgroundId: requestId, background } });
  background.width = 400; expect((await invoke(updateBackgroundCapture, body)).error?.statusCode).toBe(400);
  background.width = 500; background.requestedFrameCount = 31;
  expect((await invoke(updateBackgroundCapture, body)).error?.statusCode).toBe(400);
});
test('cancel is scoped to the patient, device and current request, preserving the saved image', async () => {
  const update = vi.spyOn(IntakeBackground, 'findOneAndUpdate').mockResolvedValue({ status: 'cancelled' } as any);
  expect((await invoke(cancelBackgroundCapture, { requestId })).error).toBeUndefined();
  expect(update.mock.calls[0][0]).toMatchObject({ patient, organization, device: deviceId, requestId });
  expect(update.mock.calls[0][1]).toEqual({ $set: { status: 'cancelled' } });
});
