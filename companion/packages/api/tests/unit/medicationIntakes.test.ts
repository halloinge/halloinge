import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import * as mediaStorage from '../../src/apps/photoMediaStorage.js';
const mocks = vi.hoisted(() => ({ schedule: vi.fn(), user: vi.fn(), settings: vi.fn(), device: vi.fn() }));
vi.mock('../../src/apps/anabox.service.js', () => ({ getIntakeSchedule: mocks.schedule }));
vi.mock('../../src/apps/apps.service.js', () => ({ getByPatient: mocks.settings }));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class extends Error {
    constructor(public statusCode: number, message: string) {
      super(message);
    }
  },
  catchAsync: (fn: any) => (req: any, res: any, next: any) => Promise.resolve(fn(req, res)).catch(next),
  usersService: { getById: mocks.user },
  devicesService: { getById: mocks.device },
}));
import {
  createIntakeTest,
  controlIntakeTest,
  createIntakeTestSchema,
  controlIntakeTestSchema,
  updateDeviceIntake,
  intakeUpdateSchema,
  getDeviceIntakes,
  getPatientIntakeDiagnostics,
  listPatientIntakes,
  listPatientIntakeReport,
  intakeReportSchema,
} from '../../src/devices/medicationIntakes.js';
const Model = mongoose.model('MedicationIntake');
const patient = '65a63cfdc48687aa35b8a97e';
const organization = '65a63cfdc48687aa35b8a97f';
const key = 'a'.repeat(64);

describe('patient intake report', () => {
  const query = { from: '2026-10-01T00:00:00.000Z', to: '2026-11-01T00:00:00.000Z' };
  it('validates dates, cursors and the explicit test opt-in', () => {
    expect(intakeReportSchema.query.parse(query).includeTests).toBe('false');
    for (const invalid of [{ ...query, from: query.to }, { ...query, cursor: 'bad' }, { ...query, includeTests: 'yes' }])
      expect(intakeReportSchema.query.safeParse(invalid).success).toBe(false);
  });
  it('scopes every page to the authorized patient and excludes frames, logs and tests by default', async () => {
    const records = Array.from({ length: 101 }, (_, i) => ({ _id: new mongoose.Types.ObjectId(), key: String(i) }));
    const limit = vi.fn(() => ({ lean: async () => records }));
    const sort = vi.fn(() => ({ limit }));
    const find = vi.spyOn(Model, 'find').mockReturnValue({ sort } as any);
    const send = vi.fn();
    const res: any = { locals: { appsPatient: { organization } }, set: vi.fn().mockReturnThis(), send };
    const next = vi.fn();
    await listPatientIntakeReport({ params: { patientId: patient }, query } as any, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(find.mock.calls[0][0]).toMatchObject({ patient, organization, isTest: { $ne: true }, scheduledAt: { $gte: query.from, $lt: query.to } });
    const projection = find.mock.calls[0][1] as any;
    expect(projection['diagnostics.result']).toBe(1);
    expect(projection.diagnostics).toBeUndefined();
    expect(projection['diagnostics.frames']).toBeUndefined();
    expect(projection['diagnostics.logs']).toBeUndefined();
    expect(projection.previews).toBeUndefined();
    expect(sort).toHaveBeenCalledWith({ _id: 1 });
    expect(limit).toHaveBeenCalledWith(101);
    const page = send.mock.calls[0][0];
    expect(page.results).toHaveLength(100);
    expect(page.nextCursor).toBe(String(records[99]._id));
    await listPatientIntakeReport({ params: { patientId: patient }, query: { ...query, cursor: page.nextCursor, asOf: page.asOf, includeTests: 'true' } } as any, res, next);
    expect(find.mock.calls[1][0]).toMatchObject({ patient, organization, _id: { $gt: records[99]._id }, createdAt: { $lte: new Date(page.asOf) } });
    expect(find.mock.calls[1][0].isTest).toBeUndefined();
  });
});
async function invoke(handler: any, body = {}) {
  const res: any = {
    locals: { device: { patient, organization, id: 'device' }, appsPatient: { organization } },
    send: vi.fn(),
    set: vi.fn(),
    status: vi.fn(),
  };
  res.set.mockReturnValue(res);
  res.status.mockReturnValue(res);
  const next = vi.fn();
  await handler({ params: { key, patientId: patient }, body }, res, next);
  return { res, error: next.mock.calls[0]?.[0] };
}
describe('intake persistence', () => {
  it('accepts explicit reported intake and no-person failures without changing the camera result', () => {
    const feedback = { completedAt: new Date().toISOString(), conclusion: 'Bereits genommen', status: 'completed', transcript: [], reportedIntake: 'taken' };
    expect(intakeUpdateSchema.body.parse({ feedback }).feedback).toEqual(feedback);
    expect(intakeUpdateSchema.body.safeParse({ feedback: { ...feedback, reportedIntake: 'probably' } }).success).toBe(false);
    expect(intakeUpdateSchema.body.parse({ problem: 'person_not_detected' })).toEqual({ problem: 'person_not_detected' });
  });
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.user.mockResolvedValue({ organization });
    mocks.schedule.mockResolvedValue({ entries: [] });
  });
  it('rejects an unassigned or cross-organization patient', async () => {
    mocks.user.mockResolvedValue({ organization: 'other' });
    expect((await invoke(getDeviceIntakes)).error?.statusCode).toBe(403);
  });
  it('passes the ANABOX patient timezone through to the device snapshot', async () => {
    mocks.settings.mockResolvedValue({ intakeDetection: { enabled: true } });
    mocks.schedule.mockResolvedValue({ connected: true, timeZone: 'America/New_York', entries: [] });
    vi.spyOn(Model, 'find').mockReturnValue({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) } as any);
    const { res, error } = await invoke(getDeviceIntakes);
    expect(error).toBeUndefined();
    expect(mocks.schedule).toHaveBeenCalledWith(patient);
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ timeZone: 'America/New_York' }));
  });
  it('rejects unknown occurrence identities', async () => {
    vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => null } as any);
    expect((await invoke(updateDeviceIntake, { problem: 'no_cup' })).error?.statusCode).toBe(404);
  });
  it('stores feedback only in the authenticated patient scope and keeps completed feedback immutable', async () => {
    vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
    const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({} as any);
    const feedback = {
      completedAt: new Date().toISOString(),
      conclusion: 'Patient berichtet Einnahme',
      status: 'completed',
      transcript: [{ role: 'user', text: 'Ja, ich habe sie genommen.' }],
    };
    expect((await invoke(updateDeviceIntake, { feedback })).error).toBeUndefined();
    expect(update).toHaveBeenCalledWith(
      { patient, organization, key, 'feedback.status': { $ne: 'completed' } },
      { $set: { feedback } }
    );
  });
  it('rejects arbitrary patient assignment and oversized transcripts', () => {
    expect(intakeUpdateSchema.body.safeParse({ patient: 'other' }).success).toBe(false);
    expect(
      intakeUpdateSchema.body.safeParse({
        feedback: {
          completedAt: new Date().toISOString(),
          conclusion: '',
          status: 'completed',
          transcript: [{ role: 'user', text: 'x'.repeat(20001) }],
        },
      }).success
    ).toBe(false);
  });
  it('reads diagnostics only inside the authorized patient and organization', async () => {
    const find = vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ diagnostics: { runId: 'run' } }) } as any);
    const { res, error } = await invoke(getPatientIntakeDiagnostics);
    expect(error).toBeUndefined();
    expect(find).toHaveBeenCalledWith({ patient, organization, key }, { diagnostics: 1 });
    expect(res.send).toHaveBeenCalledWith({ diagnostics: { runId: 'run' } });
    find.mockReturnValue({ lean: async () => null } as any);
    expect((await invoke(getPatientIntakeDiagnostics)).error?.statusCode).toBe(404);
  });
  it('keeps detailed frame data out of the frequently polled history', async () => {
    const find = vi.spyOn(Model, 'find').mockReturnValue({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) } as any);
    await invoke(listPatientIntakes);
    expect(find).toHaveBeenCalledWith({ patient }, { diagnostics: 0 });
  });
  it('stores diagnostics once and advertises their availability', async () => {
    vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
    const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({} as any);
    const diagnostics = { runId: 'run' };
    await invoke(updateDeviceIntake, { diagnostics });
    expect(update).toHaveBeenCalledWith({ patient, organization, key, diagnostics: { $exists: false } }, { $set: { diagnostics, hasDiagnostics: true } });
  });
});

describe('companion intake test controls', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.device.mockReset();
  });
  it('rejects a device assigned to another patient', async () => {
    mocks.device.mockResolvedValue({ kind: 'avatarmediki', patient: 'other', organization });
    expect((await invoke(createIntakeTest, { deviceId: 'device' })).error?.statusCode).toBe(403);
  });
  it('creates an idempotent labelled occurrence without any real calendar IDs', async () => {
    mocks.device.mockResolvedValue({ kind: 'avatarmediki', patient, organization });
    const create = vi.spyOn(Model, 'findOneAndUpdate').mockResolvedValue({ key } as any);
    const body = { deviceId: 'device', requestId: 'ccbdd41c-27d6-4aa4-9482-e2a84dd0b286', delaySeconds: 30 };
    expect((await invoke(createIntakeTest, body)).error).toBeUndefined();
    await invoke(createIntakeTest, body);
    expect(create.mock.calls[0][0]).toEqual(create.mock.calls[1][0]);
    expect(create.mock.calls[0][1].$setOnInsert).toMatchObject({ isTest: true, calendarIds: [], testDevice: 'device' });
  });
  it('never controls real intake records and rejects unavailable test transitions', async () => {
    const update = vi.spyOn(Model, 'findOneAndUpdate').mockResolvedValue(null);
    expect((await invoke(controlIntakeTest, { action: 'cup' })).error?.statusCode).toBe(409);
    expect(update.mock.calls[0][0]).toMatchObject({
      patient,
      organization,
      key,
      isTest: true,
      cupRemovedAt: { $exists: false },
    });
  });
  it('accepts a simulated cup removal before any device acknowledgement', async () => {
    const update = vi.spyOn(Model, 'findOneAndUpdate').mockResolvedValue({ key, isTest: true } as any);
    const result = await invoke(controlIntakeTest, { action: 'cup' });
    expect(result.error).toBeUndefined();
    const filter = update.mock.calls[0][0] as any;
    expect(filter.startedAt).toBeUndefined();
    expect(filter.$or).toContainEqual({ 'progress.phase': { $exists: false } });
    expect(filter.testExpiresAt).toHaveProperty('$gt');
    expect(filter.testControl).toEqual({ $exists: false });
    expect(update.mock.calls[0][1].$set.cupRemovedAt).toEqual(expect.any(String));
  });
  it('allows skipping the no-cup waiting period without a device acknowledgement', async () => {
    const update = vi.spyOn(Model, 'findOneAndUpdate').mockResolvedValue({ key, isTest: true } as any);
    expect((await invoke(controlIntakeTest, { action: 'no_cup' })).error).toBeUndefined();
    const filter = update.mock.calls[0][0] as any;
    expect(filter.startedAt).toBeUndefined();
    expect(filter.$or).toContainEqual({ 'progress.phase': { $exists: false } });
    expect(update.mock.calls[0][1]).toEqual({ $set: { testControl: 'no_cup' } });
  });
  it('still requires device acknowledgement for a simulated negative analysis', async () => {
    const update = vi.spyOn(Model, 'findOneAndUpdate').mockResolvedValue(null);
    await invoke(controlIntakeTest, { action: 'not_detected' });
    expect(update.mock.calls[0][0]).toMatchObject({ startedAt: { $exists: true } });
  });
  it('does not accept writes from another device or persist cancelled test results', async () => {
    mocks.user.mockResolvedValue({ organization });
    const find = vi
      .spyOn(Model, 'findOne')
      .mockReturnValue({ lean: async () => ({ key, isTest: true, testDevice: 'other' }) } as any);
    expect((await invoke(updateDeviceIntake, { problem: 'no_cup' })).error?.statusCode).toBe(403);
    find.mockReturnValue({ lean: async () => ({ key, isTest: true, testDevice: 'device', testControl: 'cancel' }) } as any);
    const update = vi.spyOn(Model, 'updateOne');
    expect((await invoke(updateDeviceIntake, { problem: 'no_cup' })).error).toBeUndefined();
    expect(update).not.toHaveBeenCalled();
  });
  it('validates delay, idempotency key and the fixed action list', () => {
    expect(createIntakeTestSchema.body.safeParse({ requestId: 'bad', deviceId: patient, delaySeconds: -1 }).success).toBe(
      false
    );
    expect(controlIntakeTestSchema.body.safeParse({ action: 'confirm_real_intake' }).success).toBe(false);
  });
});

it('only accepts early recording completion for an active test recording', async () => {
  const update = vi.spyOn(Model, 'findOneAndUpdate').mockResolvedValue({ key } as any);
  expect(controlIntakeTestSchema.body.safeParse({ action: 'finish_recording' }).success).toBe(true);
  expect((await invoke(controlIntakeTest, { action: 'finish_recording' })).error).toBeUndefined();
  expect(update.mock.calls[0][0]).toMatchObject({ isTest: true, 'progress.phase': 'recording', cupRemovedAt: { $exists: true }, testControl: { $exists: false } });
  expect(update.mock.calls[0][1]).toEqual({ $set: { testControl: 'finish_recording' } });
});

describe('optional intake previews', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.user.mockResolvedValue({ organization });
  });
  it('scopes preview writes to an opted-in winning run and does not overwrite existing previews', async () => {
    vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
    const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({} as any);
    const previews = { runId: 'run', status: 'unavailable', message: 'Short recording', frames: [] };
    expect((await invoke(updateDeviceIntake, { previews })).error).toBeUndefined();
    expect(update).toHaveBeenCalledWith({ patient, organization, key, 'diagnostics.runId': 'run',
      'diagnostics.algorithm.generatePreviews': true, previews: { $exists: false } }, { $set: { previews, hasPreviews: true } });
  });
  it('rejects invalid encoded JPEGs without persisting them', async () => {
    vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
    const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({} as any);
    const previews = { runId: 'run', status: 'ready', frames: [], background: {
      jpeg: 'data:image/jpeg;base64,YWJj', width: 500, height: 300,
    } };
    expect((await invoke(updateDeviceIntake, { previews })).error?.statusCode).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });
  it('accepts disabled-by-default settings and constrains the preview payload', () => {
    const background = { jpeg: 'data:image/jpeg;base64,YWJj', width: 500, height: 300,
      frameCount: 30, durationMs: 15000, firstFrameAt: new Date().toISOString(), lastFrameAt: new Date().toISOString() };
    const previews = { runId: 'run', status: 'ready', frames: [], background };
    expect(intakeUpdateSchema.body.safeParse({ previews }).success).toBe(true);
    for (const change of [{ frameCount: 1, durationMs: 0 }, { frameCount: 7, durationMs: 4300 }, { frameCount: 10, durationMs: 4500 }])
      expect(intakeUpdateSchema.body.safeParse({ previews: { ...previews, background: { ...background, ...change } } }).success).toBe(true);
    for (const change of [{ width: 501 }, { frameCount: 0 }, { frameCount: 121 }, { durationMs: -1 }, { durationMs: 660001 }, { jpeg: 'data:image/png;base64,YWJj' }])
      expect(intakeUpdateSchema.body.safeParse({ previews: { ...previews, background: { ...background, ...change } } }).success).toBe(false);
    expect(intakeUpdateSchema.body.safeParse({ previews: { ...previews, background: undefined } }).success).toBe(false);
  });
  it('reads images only inside the authorized patient and organization', async () => {
    const { getPatientIntakePreviews } = await import('../../src/devices/medicationIntakes.js');
    const find = vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ previews: { runId: 'run' } }) } as any);
    const { res, error } = await invoke(getPatientIntakePreviews);
    expect(error).toBeUndefined();
    expect(find).toHaveBeenCalledWith({ patient, organization, key }, { previews: 1 });
    expect(res.send).toHaveBeenCalledWith({ previews: { runId: 'run' } });
    expect(Model.schema.path('previews').options.select).toBe(false);
  });
});

it('verifies a real JPEG and rejects dimensions that disagree with its bytes', async () => {
  const sharp = (await import('sharp')).default;
  mocks.user.mockResolvedValue({ organization });
  vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
  const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({} as any);
  const bytes = await sharp({ create: { width: 500, height: 300, channels: 3, background: '#808080' } }).jpeg().toBuffer();
  const previews = { runId: 'run', status: 'ready', frames: [], background: {
    jpeg: `data:image/jpeg;base64,${bytes.toString('base64')}`, width: 500, height: 300,
  } };
  expect((await invoke(updateDeviceIntake, { previews })).error).toBeUndefined();
  expect(update).toHaveBeenCalledTimes(1);
  update.mockClear();
  previews.background.width = 400;
  expect((await invoke(updateDeviceIntake, { previews })).error?.statusCode).toBe(400);
  expect(update).not.toHaveBeenCalled();
});

it('passes all-frame opt-in to the device even when exposure and MediaPipe are disabled', async () => {
  mocks.user.mockResolvedValue({ organization });
  mocks.settings.mockResolvedValue({ intakeDetection: { saveAllFrames: true } });
  vi.spyOn(Model, 'find').mockReturnValue({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) } as any);
  const { res, error } = await invoke(getDeviceIntakes);
  expect(error).toBeUndefined();
  expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ saveAllFrames: true, generatePreviews: true, enableMediaPipe: false }));
});

it('validates and stores every frame JPEG and rejects mismatched image dimensions', async () => {
  const sharp = (await import('sharp')).default;
  const jpeg = 'data:image/jpeg;base64,' + (await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#fff' } }).jpeg().toBuffer()).toString('base64');
  const now = new Date().toISOString();
  const previews = { mode: 'all-frames', runId: 'frames', status: 'ready',
    background: { jpeg, width: 1000, height: 600, frameCount: 1, durationMs: 0, firstFrameAt: now, lastFrameAt: now },
    frames: [0, 1].map(frameIndex => ({ frameIndex, capturedAt: now, image: { jpeg, width: 1000, height: 600 },
      detections: [{ keypoints: [{ x: 900, y: 540, confidence: 1 }] }], selectedForDeepAi: false, selectionReason: '', relevance: null, quality: null })) };
  mocks.user.mockResolvedValue({ organization });
  vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
  const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({} as any);
  const validated = intakeUpdateSchema.body.parse({ previews });
  expect((await invoke(updateDeviceIntake, validated)).error).toBeUndefined();
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ 'diagnostics.runId': 'frames' }),
    { $set: { previews: validated.previews, hasPreviews: true } });
  update.mockClear();
  previews.frames[1].image.width = 300;
  expect((await invoke(updateDeviceIntake, { previews })).error?.statusCode).toBe(400);
  expect(update).not.toHaveBeenCalled();
});

it('round-trips a large image series through media storage and discards a duplicate write', async () => {
  const sharp = (await import('sharp')).default;
  const bytes = await sharp({ create: { width: 1000, height: 600, channels: 3, background: '#aaa' } }).jpeg().toBuffer();
  const image = { jpeg: 'data:image/jpeg;base64,' + bytes.toString('base64'), width: 1000, height: 600 };
  const time = new Date().toISOString();
  const frames = Array.from({ length: Math.ceil(5_000_000 / image.jpeg.length) }, (_, frameIndex) => ({
    frameIndex, image, capturedAt: time, detections: [], selectedForDeepAi: false, selectionReason: '', relevance: null, quality: null,
  }));
  const previews = { mode: 'all-frames', runId: 'frames', status: 'ready', frames,
    background: { ...image, frameCount: 1, durationMs: 0, firstFrameAt: time, lastFrameAt: time } };
  const body = intakeUpdateSchema.body.parse({ previews });
  mocks.user.mockResolvedValue({ organization });
  const find = vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
  const exists = vi.spyOn(Model, 'exists').mockResolvedValue({ _id: new mongoose.Types.ObjectId() });
  const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({ modifiedCount: 1 } as any);
  const store = vi.spyOn(mediaStorage, 'storePhotoMedia').mockResolvedValue();
  const remove = vi.spyOn(mediaStorage, 'deletePhotoMedia').mockResolvedValue();
  expect((await invoke(updateDeviceIntake, body)).error).toBeUndefined();
  const [{ id, data }] = store.mock.calls[0];
  expect(exists).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, key,
    'diagnostics.algorithm.saveAllFrames': true, 'diagnostics.runId': 'frames' }));
  expect(update).toHaveBeenCalledWith(expect.anything(), { $set: { previews: { mediaId: id }, hasPreviews: true } });
  update.mockResolvedValueOnce({ modifiedCount: 0 } as any);
  expect((await invoke(updateDeviceIntake, body)).error).toBeUndefined();
  expect(remove).toHaveBeenCalledWith(store.mock.calls[1][0].id);
  expect(remove).not.toHaveBeenCalledWith(id);
  find.mockReturnValue({ lean: async () => ({ previews: { mediaId: id } }) } as any);
  const read = vi.spyOn(mediaStorage, 'readPhotoMedia').mockResolvedValue(data);
  const { getPatientIntakePreviews } = await import('../../src/devices/medicationIntakes.js');
  const { res, error } = await invoke(getPatientIntakePreviews);
  expect(error).toBeUndefined();
  expect(read).toHaveBeenCalledWith(id);
  expect(res.send).toHaveBeenCalledWith({ previews });
});

it('stores a Puck trigger atomically in the authenticated scope without creating an intake result', async () => {
  vi.restoreAllMocks(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-22T06:05:00Z'));
  try {
    const { puckIntakeSchedule } = await import('../../src/devices/puckIntakeSchedule.js');
    const address = 'AA:BB:CC:DD:EE:FF';
    const settings = { enabled: true, triggerSource: 'puck' as const, puckAddress: address, timeZone: 'Europe/Berlin', dailyTimes: ['08:00'], timeoutMinutes: 60 };
    const entry = puckIntakeSchedule(patient, settings).entries[1];
    const trigger = { id: '9d3d8f84-8ca8-4592-86de-02107d775ede:3', address, kind: 'motion', at: new Date().toISOString(), test: false };
    mocks.user.mockResolvedValue({ organization }); mocks.settings.mockResolvedValue({ intakeDetection: settings }); mocks.schedule.mockClear();
    vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ ...entry, startedAt: entry.scheduledAt }) } as any);
    const update = vi.spyOn(Model, 'updateOne').mockResolvedValue({ modifiedCount: 1 } as any);
    const res: any = { locals: { device: { patient, organization, id: 'device' } }, send: vi.fn() };
    const next = vi.fn();
    await updateDeviceIntake({ params: { key: entry.key }, body: { trigger } } as any, res, next);
    expect(next).not.toHaveBeenCalled(); expect(mocks.schedule).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, key: entry.key, trigger: { $exists: false }, analysis: { $exists: false } }),
      { $set: { trigger, triggerSource: 'puck', cupRemovedAt: trigger.at } });
    expect(update.mock.calls[0][1]).not.toHaveProperty('$set.analysis');
    update.mockClear();
    await updateDeviceIntake({ params: { key: entry.key }, body: { trigger: { ...trigger, address: '11:22:33:44:55:66' } } } as any, res, next);
    expect(next.mock.calls[0][0].statusCode).toBe(409); expect(update).not.toHaveBeenCalled();
    expect(intakeUpdateSchema.body.safeParse({ trigger, problem: 'no_cup' }).success).toBe(false);
    expect(intakeUpdateSchema.body.safeParse({ trigger: { ...trigger, test: true } }).success).toBe(false);
  } finally { vi.useRealTimers(); vi.restoreAllMocks(); }
});

describe('continuous observation verification reservation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.user.mockResolvedValue({ organization });
    mocks.settings.mockResolvedValue({ intakeDetection: { enabled: true, withoutAnaboxTrigger: true } });
    vi.spyOn(Model, 'findOne').mockReturnValue({ lean: async () => ({ key }) } as any);
  });
  it('exposes the opt-in without changing ANABOX schedule identities or removal evidence', async () => {
    const entry = { key, scheduledAt: new Date().toISOString(), cupRemovedAt: new Date().toISOString(), names: ['Plan'] };
    mocks.schedule.mockResolvedValue({ connected: true, entries: [entry] });
    vi.spyOn(Model, 'find').mockReturnValue({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) } as any);
    const { res, error } = await invoke(getDeviceIntakes);
    expect(error).toBeUndefined();
    expect(res.send).toHaveBeenCalledWith(expect.objectContaining({ withoutAnaboxTrigger: true, entries: [entry] }));
    mocks.settings.mockResolvedValue({ intakeDetection: { enabled: true } });
    expect((await invoke(getDeviceIntakes)).res.send).toHaveBeenCalledWith(expect.objectContaining({ withoutAnaboxTrigger: false }));
  });
  it('atomically permits only one verification run across concurrent devices or reloads', async () => {
    const update = vi.spyOn(Model, 'updateOne').mockResolvedValueOnce({ modifiedCount: 1 } as any).mockResolvedValue({ modifiedCount: 0 } as any);
    const body = { verificationStartedAt: new Date().toISOString() };
    expect((await invoke(updateDeviceIntake, body)).error).toBeUndefined();
    expect((await invoke(updateDeviceIntake, body)).error?.statusCode).toBe(409);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ patient, organization, key, verificationStartedAt: { $exists: false }, analysis: { $exists: false } }),
      { $set: { verificationStartedAt: expect.any(String) } });
  });
  it('rejects claims for disabled monitoring, standard ANABOX and Puck', async () => {
    const update = vi.spyOn(Model, 'updateOne');
    for (const intakeDetection of [{ enabled: false, withoutAnaboxTrigger: true }, { enabled: true }, { enabled: true, triggerSource: 'puck', withoutAnaboxTrigger: true }]) {
      mocks.settings.mockResolvedValue({ intakeDetection });
      expect((await invoke(updateDeviceIntake, { verificationStartedAt: new Date().toISOString() })).error?.statusCode).toBe(409);
    }
    expect(update).not.toHaveBeenCalled();
  });
  it('keeps claims separate from results and rejects invalid claim timestamps', () => {
    expect(intakeUpdateSchema.body.safeParse({ verificationStartedAt: 'bad' }).success).toBe(false);
    expect(intakeUpdateSchema.body.safeParse({ verificationStartedAt: new Date().toISOString(), problem: 'no_cup' }).success).toBe(false);
  });
});
