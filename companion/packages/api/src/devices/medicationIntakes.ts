import { puckAddressSchema } from './puckAddress.schema.js';
import { acceptsPuckTrigger, puckIntakeSchedule } from './puckIntakeSchedule.js';
import sharp from 'sharp';
import { storePhotoMedia, readPhotoMedia, deletePhotoMedia } from '../apps/photoMediaStorage.js';
import { intakePreviewsSchema } from './intakePreviews.schema.js';
import { intakeDiagnosticsSchema } from './intakeDiagnostics.schema.js';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ApiError, catchAsync, usersService, devicesService } from '@internetderdinge/api';
import { getIntakeSchedule } from '../apps/anabox.service.js';
import { getByPatient } from '../apps/apps.service.js';

const schema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, required: true },
    organization: { type: mongoose.Schema.Types.ObjectId, required: true },
    key: { type: String, required: true },
    scheduledAt: { type: String, required: true },
    names: [String],
    calendarIds: [String],
    startedAt: String,
    cupReceivedAt: String,
    verificationStartedAt: String,
    cupRemovedAt: String,
    triggerSource: String,
    trigger: Object,
    analysis: Object,
    diagnostics: Object,
    hasDiagnostics: Boolean,
    previews: { type: Object, select: false },
    hasPreviews: Boolean,
    feedback: Object,
    problem: String,
    isTest: Boolean,
    testDevice: mongoose.Schema.Types.ObjectId,
    testExpiresAt: Date,
    testControl: String,
    progress: Object,
  },
  { timestamps: true }
);
schema.index({ patient: 1, key: 1 }, { unique: true });
schema.index({ patient: 1, 'trigger.id': 1 }, { unique: true, partialFilterExpression: { 'trigger.id': { $type: 'string' } } });
const Intake = mongoose.models.MedicationIntake ? mongoose.model<mongoose.InferSchemaType<typeof schema>>('MedicationIntake') : mongoose.model('MedicationIntake', schema);

export const intakeUpdateSchema = {
  params: z.object({ key: z.string().regex(/^[a-f\d]{64}$/) }),
  body: z
    .object({
      trigger: z.object({
        id: z.string().regex(/^[a-f0-9-]{36}:\d{1,10}$/),
        address: puckAddressSchema,
        kind: z.enum(['motion', 'button']), at: z.string().datetime(), test: z.literal(false),
      }).strict().optional(),
      diagnostics: intakeDiagnosticsSchema.optional(),
      previews: intakePreviewsSchema.optional(),
      progress: z
        .object({
          phase: z.enum(['waiting', 'recording', 'queued', 'analyzing', 'question', 'chat', 'done']),
          frameCount: z.number().int().min(0).max(10000),
        })
        .optional(),
      verificationStartedAt: z.string().datetime().optional(),
      startedAt: z.string().datetime().optional(),
      cupReceivedAt: z.string().datetime().optional(),
      problem: z.enum(['no_cup', 'camera_unavailable', 'person_not_detected', 'analysis_failed', 'interrupted']).optional(),
      analysis: z
        .object({
          runId: z.string().max(150),
          completedAt: z.string().datetime(),
          tookMedication: z.boolean(),
          probability: z.number().min(0).max(100).nullable(),
          reason: z.string().max(10000),
          frameCount: z.number().int().nonnegative(),
          firstFrameAt: z.string().datetime().nullable(),
          lastFrameAt: z.string().datetime().nullable(),
        })
        .optional(),
      feedback: z
        .object({
          completedAt: z.string().datetime(),
          conclusion: z.string().max(10000),
          reportedIntake: z.enum(['taken', 'not_taken', 'unclear']).optional(),
          transcript: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(20000) })).max(500),
          status: z.enum(['completed', 'interrupted']),
        })
        .optional(),
    })
    .strict().refine(value => !value.verificationStartedAt || Object.keys(value).length === 1, 'Verification claims must be sent separately')
    .refine(value => !value.trigger || Object.keys(value).length === 1, 'Puck signals must be sent separately from observation results'),
};

async function deviceScope(res: any) {
  const device = res.locals.device;
  const patient = String(device?.patient || '');
  const organization = String(device?.organization || '');
  const user: any = patient ? await usersService.getById(patient) : null;
  if (!user || String(user.organization) !== organization) throw new ApiError(403, 'No assigned patient');
  return { patient, organization };
}

export const getDeviceIntakes = catchAsync(async (_req: any, res: any) => {
  const scope = await deviceScope(res);
  const settings: any = await getByPatient(scope.patient);
  const enabled = settings?.intakeDetection?.enabled === true;
  const deviceId = String(res.locals.device.id || res.locals.device._id);
  const records = await Intake.find(scope, { diagnostics: 0 }).sort({ scheduledAt: -1 }).limit(200).lean();
  const tests = records.filter((entry: any) => entry.isTest && String(entry.testDevice) === deviceId);
  let schedule: Awaited<ReturnType<typeof getIntakeSchedule>> = { connected: false, entries: [] };
  try {
    if (enabled) schedule = settings?.intakeDetection?.triggerSource === 'puck'
      ? puckIntakeSchedule(scope.patient, settings.intakeDetection) : await getIntakeSchedule(scope.patient);
  } catch (error) {
    if (!tests.length) throw error;
  }
  const testEntries = tests.map((entry: any) => ({
    key: entry.key,
    scheduledAt: entry.scheduledAt,
    names: entry.names,
    cupRemovedAt: entry.cupRemovedAt || null,
    isTest: true,
    testControl: Date.now() >= new Date(entry.testExpiresAt).getTime() ? 'cancel' : entry.testControl,
  }));
  res.set('cache-control', 'no-store').send({
    ...schedule,
    entries: [...schedule.entries.map(entry => {
      const record = records.find((r: any) => r.key === entry.key && r.triggerSource === 'puck');
      return settings?.intakeDetection?.triggerSource === 'puck'
        ? { ...entry, cupRemovedAt: record?.trigger?.at || null, triggerSource: 'puck' } : entry;
    }), ...testEntries],
    triggerSource: settings?.intakeDetection?.triggerSource || 'anabox',
    withoutAnaboxTrigger: settings?.intakeDetection?.triggerSource !== 'puck' && settings?.intakeDetection?.withoutAnaboxTrigger === true,
    puckAddress: settings?.intakeDetection?.puckAddress || null,
    enabled: enabled || tests.length > 0,
    monitoringEnabled: enabled,
    saveAllFrames: settings?.intakeDetection?.saveAllFrames === true,
    generatePreviews: settings?.intakeDetection?.generatePreviews === true || settings?.intakeDetection?.enableMediaPipe === true || settings?.intakeDetection?.saveAllFrames === true,
    enableMediaPipe: settings?.intakeDetection?.enableMediaPipe === true,
    mediaPipeAllFrames: settings?.intakeDetection?.mediaPipeAllFrames === true,
    timeoutMinutes: settings?.intakeDetection?.timeoutMinutes || 60,
    records: records.filter((entry: any) => !entry.isTest || String(entry.testDevice) === deviceId),
  });
});

export const updateDeviceIntake = catchAsync(async (req: any, res: any) => {
  const scope = await deviceScope(res);
  const filter = { ...scope, key: req.params.key };
  const existing: any = await Intake.findOne(filter, { diagnostics: 0 }).lean();
  if (existing?.isTest && String(existing.testDevice) !== String(res.locals.device.id || res.locals.device._id))
    throw new ApiError(403, 'Test belongs to another device');
  if (existing?.isTest && (existing.testControl === 'cancel' || Date.now() >= new Date(existing.testExpiresAt).getTime())) {
    res.send(existing);
    return;
  }
  const settings: any = await getByPatient(scope.patient);
  const schedule = existing && (existing.isTest || (!req.body.cupReceivedAt && !req.body.trigger)) ? null
    : settings?.intakeDetection?.triggerSource === 'puck'
      ? puckIntakeSchedule(scope.patient, settings.intakeDetection) : await getIntakeSchedule(scope.patient);
  const occurrence = schedule?.entries.find((e) => e.key === req.params.key);
  if (!existing && !occurrence) throw new ApiError(404, 'Unknown Memo intake occurrence');
  if (!existing && occurrence && Date.parse(occurrence.scheduledAt) > Date.now())
    throw new ApiError(409, 'Intake is not due');
  if (req.body.trigger && !acceptsPuckTrigger({ settings: settings?.intakeDetection || {}, occurrence,
    existing, signal: req.body.trigger, now: Date.now() }))
    throw new ApiError(409, 'Puck signal does not match a waiting intake');
  // Atomic first insert; retries cannot reset the observation or overwrite the schedule.
  if (!existing && occurrence) {
    await Intake.updateOne(filter, { $setOnInsert: { ...filter, ...occurrence } }, { upsert: true });
  }
  if (req.body.cupReceivedAt && occurrence?.cupRemovedAt) {
    await Intake.updateOne(filter, { $set: { cupRemovedAt: occurrence.cupRemovedAt } });
  }
  if (req.body.verificationStartedAt) {
    if (!settings?.intakeDetection?.enabled || !settings?.intakeDetection?.withoutAnaboxTrigger ||
        settings?.intakeDetection?.triggerSource === 'puck' || existing?.isTest)
      throw new ApiError(409, 'Continuous intake verification is not enabled');
    // One verification run per occurrence, including across devices and reloads.
    const claim = await Intake.updateOne({ ...filter, verificationStartedAt: { $exists: false },
      analysis: { $exists: false }, problem: { $exists: false }, 'feedback.status': { $ne: 'completed' } },
      { $set: { verificationStartedAt: new Date().toISOString() } });
    if (!claim.modifiedCount) throw new ApiError(409, 'Intake verification has already started');
    res.send({ claimed: true });
    return;
  }
  for (const [field, value] of Object.entries(req.body)) {
    if (field === 'trigger') {
      try {
        const result = await Intake.updateOne({ ...filter, trigger: { $exists: false }, cupReceivedAt: { $exists: false },
          analysis: { $exists: false }, feedback: { $exists: false }, problem: { $exists: false } },
          { $set: { trigger: value, triggerSource: 'puck', cupRemovedAt: req.body.trigger.at } });
        if (!result.modifiedCount) throw new ApiError(409, 'Intake has already been triggered');
      } catch (error: any) {
        if (error.code === 11000) throw new ApiError(409, 'Puck signal has already been used');
        throw error;
      }
      continue;
    }
    if (field === 'progress') {
      if (existing?.isTest)
        await Intake.updateOne(filter, {
          $set: { progress: { ...(value as object), receivedAt: new Date().toISOString() } },
        });
      continue;
    }
    if (field === 'previews') {
      const previews = value as z.infer<typeof intakePreviewsSchema>;
      const images = [previews.background, ...previews.frames.map(frame => frame.image)].filter((image) => image !== undefined);
      for (const image of images) {
        // Verify the encoded file itself, not just caller-supplied dimensions.
        const bytes = Buffer.from(image.jpeg.split(',')[1], 'base64');
        const metadata = await sharp(bytes, { limitInputPixels: previews.mode === 'all-frames' ? 2_000_000 : 500_000 }).metadata()
          .catch(() => { throw new ApiError(400, 'Invalid preview JPEG'); });
        if (metadata.format !== 'jpeg' || metadata.width !== image.width ||
            metadata.height !== image.height)
          throw new ApiError(400, 'Preview must be a JPEG at the declared size');
      }
      // Optional images must belong to the winning run and an opted-in report.
      const previewFilter = { ...filter, 'diagnostics.runId': previews.runId,
        'diagnostics.algorithm.generatePreviews': true, previews: { $exists: false },
        ...(previews.mode === 'all-frames' ? { 'diagnostics.algorithm.saveAllFrames': true } : {}) };
      // Keep larger series outside the intake so they cannot exceed MongoDB's document limit.
      if (images.reduce((sum, image) => sum + image.jpeg.length, 0) > 5_000_000) {
        if (await Intake.exists(previewFilter)) {
          const mediaId = new mongoose.Types.ObjectId();
          try {
            await storePhotoMedia({ id: mediaId, data: Buffer.from(JSON.stringify(previews)),
              filename: 'intake-previews.json', contentType: 'application/json', ...scope });
            const saved = await Intake.updateOne(previewFilter, { $set: { previews: { mediaId }, hasPreviews: true } });
            if (!saved.modifiedCount) await deletePhotoMedia(mediaId);
          } catch (error) {
            // An update can commit before a connection error reaches this process.
            if (!await Intake.exists({ ...filter, 'previews.mediaId': mediaId }))
              await deletePhotoMedia(mediaId);
            throw error;
          }
        }
      } else {
        await Intake.updateOne(previewFilter, { $set: { previews, hasPreviews: true } });
      }
      continue;
    }
    if (field === 'diagnostics') {
      await Intake.updateOne({ ...filter, diagnostics: { $exists: false } }, {
        $set: { diagnostics: value, hasDiagnostics: true },
      });
      continue;
    }
    // First result wins across duplicate polls/devices. Interrupted feedback may be completed later.
    const condition = field === 'feedback' ? { 'feedback.status': { $ne: 'completed' } } : { [field]: { $exists: false } };
    await Intake.updateOne({ ...filter, ...condition }, { $set: { [field]: value } });
  }
  res.send(await Intake.findOne(filter, { diagnostics: 0 }).lean());
});

export const listPatientIntakes = catchAsync(async (req: any, res: any) => {
  // validateAppsPatient already checks caretaker access to this patient.
  const records = await Intake.find({ patient: req.params.patientId }, { diagnostics: 0 }).sort({ scheduledAt: -1 }).limit(200).lean();
  res.set('cache-control', 'no-store').send({ results: records });
});

export const intakeReportSchema = {
  params: z.object({ patientId: z.string().regex(/^[a-f\d]{24}$/i) }),
  query: z.object({
    from: z.string().datetime(),
    to: z.string().datetime(),
    includeTests: z.enum(['true', 'false']).default('false'),
    cursor: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    // Reuse the first page's cutoff so new observations cannot extend an export.
    asOf: z.string().datetime().optional(),
  }).refine(value => Date.parse(value.from) < Date.parse(value.to), {
    message: 'Report end must be after its start',
  }),
};

export const listPatientIntakeReport = catchAsync(async (req: any, res: any) => {
  const query = intakeReportSchema.query.parse(req.query);
  const asOf = new Date(Math.min(Date.now(), query.asOf ? Date.parse(query.asOf) : Date.now())).toISOString();
  const records = await Intake.find({
    patient: req.params.patientId,
    organization: String(res.locals.appsPatient.organization),
    scheduledAt: { $gte: query.from, $lt: query.to },
    createdAt: { $lte: new Date(asOf) },
    ...(query.includeTests === 'true' ? {} : { isTest: { $ne: true } }),
    ...(query.cursor ? { _id: { $gt: new mongoose.Types.ObjectId(query.cursor) } } : {}),
  }, {
    key: 1, scheduledAt: 1, names: 1, isTest: 1, startedAt: 1,
    triggerSource: 1, trigger: 1, cupRemovedAt: 1, cupReceivedAt: 1, problem: 1, analysis: 1, feedback: 1,
    'diagnostics.runId': 1, 'diagnostics.processingDurationMs': 1, 'diagnostics.result': 1,
  }).sort({ _id: 1 }).limit(101).lean();
  const page = records.slice(0, 100);
  res.set('cache-control', 'no-store').send({
    results: page,
    nextCursor: records.length > 100 ? String(page[page.length - 1]._id) : null,
    asOf,
  });
});

export const intakeDiagnosticsParamsSchema = {
  params: z.object({ patientId: z.string().regex(/^[a-f\d]{24}$/i), key: z.string().regex(/^[a-f\d]{64}$/) }),
};
export const getPatientIntakeDiagnostics = catchAsync(async (req: any, res: any) => {
  // This route uses the same caretaker/patient authorization as the history.
  const entry = await Intake.findOne({
    patient: req.params.patientId,
    organization: String(res.locals.appsPatient.organization),
    key: req.params.key,
  }, { diagnostics: 1 }).lean();
  if (!entry) throw new ApiError(404, 'Intake observation not found');
  res.set('cache-control', 'no-store').send({ diagnostics: entry.diagnostics || null });
});

export const getPatientIntakePreviews = catchAsync(async (req: any, res: any) => {
  const entry = await Intake.findOne({
    patient: req.params.patientId,
    organization: String(res.locals.appsPatient.organization),
    key: req.params.key,
  }, { previews: 1 }).lean();
  if (!entry) throw new ApiError(404, 'Intake observation not found');
  const previews = entry.previews?.mediaId
    ? JSON.parse((await readPhotoMedia(entry.previews.mediaId)).toString('utf8'))
    : entry.previews;
  res.set('cache-control', 'no-store').send({ previews: previews || null });
});

const patientParam = z.string().regex(/^[a-f\d]{24}$/i);
export const createIntakeTestSchema = {
  params: z.object({ patientId: patientParam }),
  body: z
    .object({
      requestId: z.string().uuid(),
      deviceId: patientParam,
      delaySeconds: z.number().int().min(0).max(60).default(0),
    })
    .strict(),
};
export const controlIntakeTestSchema = {
  params: z.object({ patientId: patientParam, key: z.string().regex(/^[a-f\d]{64}$/) }),
  body: z.object({ action: z.enum(['cup', 'no_cup', 'not_detected', 'finish_recording', 'cancel']) }).strict(),
};
export const createIntakeTest = catchAsync(async (req: any, res: any) => {
  const patient = res.locals.appsPatient;
  const organization = String(patient.organization);
  const device: any = await devicesService.getById(req.body.deviceId);
  if (
    !device ||
    device.kind !== 'avatarmediki' ||
    String(device.patient) !== req.params.patientId ||
    String(device.organization) !== organization
  )
    throw new ApiError(403, 'Choose an AvatarMediKi device assigned to this patient');
  const key = createHash('sha256').update(`intake-test:${req.params.patientId}:${req.body.requestId}`).digest('hex');
  const filter = { patient: req.params.patientId, organization, key, isTest: true };
  const now = Date.now();
  const entry = await Intake.findOneAndUpdate(
    filter,
    {
      $setOnInsert: {
        ...filter,
        testDevice: req.body.deviceId,
        scheduledAt: new Date(now + req.body.delaySeconds * 1000).toISOString(),
        names: ['Test der Einnahmeerkennung'],
        calendarIds: [],
        testExpiresAt: new Date(now + 15 * 60_000),
      },
    },
    { upsert: true, new: true }
  );
  res.status(201).send(entry);
});
export const controlIntakeTest = catchAsync(async (req: any, res: any) => {
  const filter = {
    patient: req.params.patientId,
    organization: String(res.locals.appsPatient.organization),
    key: req.params.key,
    isTest: true,
  };
  const action = req.body.action;
  const update = action === 'cup' ? { cupRemovedAt: new Date().toISOString() } : { testControl: action };
  const entry = await Intake.findOneAndUpdate(
    {
      ...filter,
      testControl: { $ne: 'cancel' },
      testExpiresAt: { $gt: new Date() },
      ...(action === 'cancel'
        ? {}
        : {
            ...(['cup', 'no_cup'].includes(action)
              ? {
                  $or: [
                    { 'progress.phase': { $exists: false } },
                    { 'progress.phase': { $in: ['waiting', 'recording', 'queued'] } },
                  ],
                }
              : { startedAt: { $exists: true }, 'progress.phase': { $in: ['waiting', 'recording', 'queued'] } }),
            ...(action === 'finish_recording'
              ? { 'progress.phase': 'recording', cupRemovedAt: { $exists: true }, testControl: { $exists: false } }
              : {}),
            'analysis.completedAt': { $exists: false },
            'feedback.completedAt': { $exists: false },
            ...(action === 'cup' ? { cupRemovedAt: { $exists: false }, testControl: { $exists: false } } : {}),
          }),
    },
    { $set: update },
    { new: true }
  );
  if (!entry) throw new ApiError(409, 'Test is not ready, already completed or expired');
  res.send(entry);
});
