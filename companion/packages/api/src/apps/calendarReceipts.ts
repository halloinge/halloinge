import mongoose from 'mongoose';
import { changeCancellation } from './meetingCancellations.js';
import type { Request, Response } from 'express';
import { catchAsync } from '@internetderdinge/api';
import { z } from 'zod';
import type { CalendarEntrySettings } from './apps.service.js';
import { CALENDAR_ENTRY_ID_PATTERN, MAX_CALENDAR_REMINDER_MINUTES } from './calendarSettings.js';

const receipt = z.object({
  id: z.string().regex(CALENDAR_ENTRY_ID_PATTERN),
  startAt: z.string().datetime(),
  reminderMinutesBefore: z.number().int().min(0).max(MAX_CALENDAR_REMINDER_MINUTES),
  acknowledgedAt: z.string().datetime(),
}).strict();
export const calendarSyncRequest = {
  body: z.object({
    patientId: z.string().regex(/^[a-f0-9]{24}$/i),
    receipts: z.array(receipt).max(200),
    meetingReply: z.object({
      id: z.string().regex(CALENDAR_ENTRY_ID_PATTERN),
      startAt: z.string().datetime(),
      cancelled: z.boolean(),
    }).strict().optional(),
  }).strict(),
};
export const calendarSyncResponse = z.object({
  lastReceivedAt: z.string().datetime().nullable(),
  receipts: z.array(receipt),
});

// Keep delivery metadata separate from editable settings. No event text or contact data.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  organization: { type: mongoose.Schema.Types.ObjectId, required: true },
  patient: { type: mongoose.Schema.Types.ObjectId, required: true },
  receivedAt: { type: Date, required: true, expires: 30 * 86400 },
  eventId: String,
  startAt: Date,
  reminderMinutesBefore: Number,
  acknowledgedAt: Date,
});
schema.index({ patient: 1, organization: 1, receivedAt: -1 });
export const CalendarReceipt = mongoose.model('CalendarReceipt', schema);

export const receiveCalendar = catchAsync(async (req: Request, res: Response) => {
  const { device, deviceSettings } = res.locals;
  const { patientId, receipts, meetingReply } = calendarSyncRequest.body.parse(req.body);
  if (!device.patient || String(device.patient) !== patientId) return res.sendStatus(403);
  const scope = { organization: device.organization, patient: device.patient };
  const events: CalendarEntrySettings[] = deviceSettings?.calendar?.entries ?? [];
  if (meetingReply) {
    // Replying to a meeting does not acknowledge unrelated calendar reminders.
    if (receipts.length) return res.sendStatus(400);
    const changed = await changeCancellation(String(device.organization), patientId, events, meetingReply);
    return res.sendStatus(changed ? 204 : 409);
  }
  const receivedAt = new Date();
  const prefix = [device.organization, patientId, device.id].join(':');
  const updates = receipts.flatMap(({ id, startAt, reminderMinutesBefore, acknowledgedAt }) => {
    const due = Date.parse(startAt) - reminderMinutesBefore * 60000;
    const time = Date.parse(acknowledgedAt);
    if (time < due || time > due + 7200000 || time > receivedAt.getTime() + 60000 ||
        receivedAt.getTime() - time > 30 * 86400000 ||
        !events.some(item => item.id === id && item.startAt === startAt &&
          item.reminderMinutesBefore === reminderMinutesBefore)) return [];
    // Replaying the same offline acknowledgement must preserve its first timestamp.
    return [{ updateOne: {
      filter: { _id: [prefix, id, startAt, reminderMinutesBefore].join(':') },
      update: { $setOnInsert: { ...scope, receivedAt, eventId: id, startAt: new Date(startAt),
        reminderMinutesBefore, acknowledgedAt: new Date(time) } },
      upsert: true,
    } }];
  });
  await CalendarReceipt.bulkWrite([
    { updateOne: { filter: { _id: prefix }, update: { $set: { ...scope, receivedAt } }, upsert: true } },
    ...updates,
  ]);
  return res.status(204).end();
});

export const listCalendarReceipts = catchAsync(async (req: Request, res: Response) => {
  const scope = { organization: res.locals.appsPatient.organization, patient: req.params.patientId };
  const [last, rows] = await Promise.all([
    CalendarReceipt.findOne({ ...scope, eventId: null }).sort({ receivedAt: -1 }).lean(),
    CalendarReceipt.find({ ...scope, eventId: { $exists: true } }).sort({ receivedAt: -1 }).limit(200).lean(),
  ]);
  res.set('cache-control', 'private, no-store').send({
    lastReceivedAt: last?.receivedAt ?? null,
    receipts: rows.map(({ eventId, startAt, reminderMinutesBefore, acknowledgedAt }) =>
      ({ id: eventId, startAt, reminderMinutesBefore, acknowledgedAt })),
  });
});
