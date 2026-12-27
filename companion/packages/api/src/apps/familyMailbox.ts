import { dueGreetings } from './videoGreetings.js';
import { mailboxEntries } from './familyMailboxMetadata.js';
import { publishedIssue } from './familyPaper.js';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { catchAsync } from '@internetderdinge/api';
import Apps from './apps.model.js';

export const mailboxOpenedSchema = {
  params: z.object({ kind: z.enum(['media', 'text']), entryId: z.string().regex(/^[a-f\d]{24}$/i) }),
};

export const listFamilyMailbox = catchAsync(async (req: Request, res: Response) => {
  const app = await Apps.findOne({ patient: req.params.patientId }).select('-photos.data');
  res.set('cache-control', 'private, no-store').send({ results: mailboxEntries(app) });
});

export const listDeviceMailbox = catchAsync(async (_req: Request, res: Response) => {
  const device = res.locals.device;
  const app = device.patient ? await Apps.findOne({
    patient: device.patient, organization: device.organization,
  }).select('-photos.data +familyPaper') : null;
  const paper = publishedIssue(app?.familyPaper);
  res.set('cache-control', 'private, no-store').send({
    results: [
      ...await dueGreetings({ patient: device.patient, organization: device.organization }, app?.call?.contacts),
      ...mailboxEntries(app),
    ],
    ...(paper && { paper }),
    ...(app?.deviceUi?.dataSaver ? { dataSaver: true } : {}),
  });
});

export const markDeviceMailboxOpened = catchAsync(async (req: Request, res: Response) => {
  const device = res.locals.device;
  if (!device.patient) return res.status(404).send({ message: 'Message not found' });
  const field = req.params.kind === 'text' ? 'homeScreenTexts' : 'photos';
  const scope = { patient: device.patient, organization: device.organization };
  // The device identity owns the patient scope. A retry must retain the first opening time.
  await Apps.updateOne({ ...scope, [field]: { $elemMatch: { _id: req.params.entryId, openedAt: null } } }, {
    $set: { [`${field}.$.openedAt`]: new Date() },
  });
  const exists = await Apps.exists({ ...scope, [`${field}._id`]: req.params.entryId });
  if (!exists) return res.status(404).send({ message: 'Message not found' });
  return res.status(204).end();
});

export const photoReplySchema = {
  params: z.object({ entryId: z.string().regex(/^[a-f0-9]{24}$/i) }),
  body: z.union([
    z.object({ heart: z.boolean(), patientId: z.string().regex(/^[a-f0-9]{24}$/i).optional() }).strict(),
    z.object({
      contentType: z.enum(['audio/webm', 'audio/ogg', 'audio/mp4']),
      data: z.string().min(16).max(65536).regex(/^[a-zA-Z0-9+/]+={0,2}$/),
    }).strict(),
  ]),
};

// One short reply per photo. Replacing it frees the previous bytes, and deleting
// the parent removes the reply as part of the same operation.
export const replyToPhoto = catchAsync(async (req: Request, res: Response) => {
  const { patient, organization } = res.locals.device;
  if (!patient || !organization) return res.status(403).end();
  const reply = photoReplySchema.body.parse(req.body);
  if ('heart' in reply && reply.patientId && reply.patientId !== String(patient)) return res.status(403).end();
  const fields: Record<string, unknown> = {};
  if ('heart' in reply) fields['photos.$.heart'] = reply.heart;
  else {
    const bytes = Buffer.from(reply.data, 'base64');
    const signature = reply.contentType === 'audio/mp4' ? bytes.subarray(4, 8).toString() === 'ftyp'
      : reply.contentType === 'audio/ogg' ? bytes.subarray(0, 4).toString() === 'OggS'
      : bytes.subarray(0, 4).toString('hex') === '1a45dfa3';
    if (!signature || bytes.toString('base64') !== reply.data) return res.status(400).end();
    fields['photos.$.voiceReply'] = bytes;
    fields['photos.$.voiceType'] = reply.contentType;
    fields['photos.$.voiceAt'] = new Date();
  }
  const result = await Apps.updateOne({
    patient, organization, photos: { $elemMatch: { _id: req.params.entryId, contentType: /^image\// } },
  }, { $set: fields });
  return res.status(result.matchedCount ? 204 : 404).end();
});

export const readPhotoReply = catchAsync(async (req: Request, res: Response) => {
  const app = await Apps.findOne({
    patient: req.params.patientId,
    organization: res.locals.appsPatient.organization,
    'photos._id': req.params.photoId,
  }).select('photos._id photos.voiceType +photos.voiceReply');
  const photo = app?.photos?.find(item => String(item._id) === req.params.photoId);
  if (!photo?.voiceReply || !photo.voiceType) return res.status(404).end();
  return res.set('cache-control', 'private, no-store').set('x-content-type-options', 'nosniff')
    .type(photo.voiceType).send(Buffer.from(photo.voiceReply));
});
