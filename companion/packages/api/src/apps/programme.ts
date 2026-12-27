import { randomUUID } from 'node:crypto';
import { applyCancellations } from './meetingCancellations.js';
import { ApiError, catchAsync, User } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Apps from './apps.model.js';
import type { CallIdentity } from '../routes/v1/callIdentity.js';
import { CALENDAR_ENTRY_ID_PATTERN, MAX_CALENDAR_ENTRIES } from './calendarSettings.js';
import type { CalendarEntrySettings } from './apps.service.js';

const schema = new mongoose.Schema({
  _id: { type: String, default: randomUUID },
  organization: { type: mongoose.Schema.Types.ObjectId, required: true },
  patients: [{ type: mongoose.Schema.Types.ObjectId, required: true }],
  moderator: { type: mongoose.Schema.Types.ObjectId, required: true },
  title: { type: String, required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true, expires: 0 },
});
schema.index({ organization: 1, patients: 1, startAt: 1 });
export const Programme = mongoose.model('Programme', schema);
const memberId = z.string().regex(/^[a-f0-9]{24}$/);
export const programmeBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('cancel'), id: z.string().uuid() }).strict(),
  z.object({
    action: z.literal('invite'), title: z.string().trim().min(1).max(120), startAt: z.string().datetime(),
    moderator: memberId, patients: z.array(memberId).min(1).max(7).refine(ids => new Set(ids).size === ids.length),
  }).strict(),
]);
const active = { status: { $nin: ['invited', 'disabled', 'revoked'] } };
const members = { ...active, category: { $ne: 'patient' }, role: { $in: ['admin', 'user'] }, owner: { $exists: true, $ne: null } };
const residents = { ...active, $or: [{ category: 'patient' }, { role: 'patient' }] };

export const programme = catchAsync(async (req: Request, res: Response) => {
  const organization = res.locals.appsPatient.organization;
  const owner = req.auth?.sub;
  if (!owner) throw new ApiError(403, 'Membership required');
  const actor = await User.findOne({ ...active, role: { $in: ['admin', 'user'] }, organization, owner });
  if (!actor) throw new ApiError(403, 'Membership required');
  const manage = actor.role === 'admin';
  if (req.method === 'GET') {
    const events = await Programme.find({ organization, endAt: { $gt: new Date() },
      ...(manage ? {} : { moderator: actor._id }) }).sort({ startAt: 1 }).limit(200);
    const people = manage ? await User.find({ organization, ...active }).select('name meta role category status owner') : [];
    const label = (user: any) => ({ id: String(user._id), name: user.name ||
      [user.meta?.firstName, user.meta?.lastName].filter(Boolean).join(' ') || 'Profil ' + String(user._id).slice(-5) });
    return res.send({
      manage,
      patients: people.filter(p => p.category === 'patient' || p.role === 'patient').map(label),
      moderators: people.filter(p => p.category !== 'patient' && p.owner && ['admin', 'user'].includes(String(p.role))).map(label),
      events: events.map(event => ({ id: event._id, title: event.title, startAt: event.startAt, endAt: event.endAt,
        hosting: String(event.moderator) === String(actor._id), ...(manage ? {
          moderator: event.moderator, patients: event.patients,
        } : {}) })),
    });
  }
  if (!manage) throw new ApiError(403, 'Group administrator required');
  const body = programmeBody.parse(req.body);
  if (body.action === 'cancel') {
    await Programme.deleteOne({ organization, _id: body.id });
    return res.sendStatus(204);
  }
  const start = Date.parse(body.startAt);
  if (start < Date.now() - 60000 || start > Date.now() + 366 * 86400000) throw new ApiError(400, 'Invalid start');
  const { patients, moderator, title } = body;
  const filter = { organization, patient: { $in: patients }, 'call.contacts': {
    $elemMatch: { user: moderator, kind: { $ne: 'phone' } },
  } };
  if (!await User.exists({ organization, ...members, _id: moderator }) ||
      await User.countDocuments({ organization, ...residents, _id: { $in: patients } }) !== patients.length ||
      (await Apps.distinct('patient', filter)).length !== patients.length) {
    throw new ApiError(403, 'A permitted moderator is required for every profile');
  }
  const event = await Programme.create({ organization, moderator, patients, title, startAt: new Date(start),
    endAt: new Date(start + 3600000) });
  return res.status(201).send({ id: event._id });
});

export async function withProgramme(calendar: CalendarEntrySettings[], organization: string,
  patient: string, contacts: string[]): Promise<CalendarEntrySettings[]> {
  const entries = await applyCancellations(organization, patient, calendar);
  const hosts = contacts.filter(id => memberId.safeParse(id).success);
  if (!hosts.length || entries.length >= MAX_CALENDAR_ENTRIES) return entries;
  const events = await Programme.find({ organization, patients: patient, moderator: { $in: hosts },
    endAt: { $gt: new Date() } }).sort({ startAt: 1 }).limit(MAX_CALENDAR_ENTRIES - entries.length);
  return [...entries, ...events.filter(e => !entries.some(other => other.id === e._id)).map(e => ({
    id: String(e._id), title: e.title, startAt: e.startAt.toISOString(), endAt: e.endAt.toISOString(),
    reminderMinutesBefore: 5, meetingGuests: [String(e.moderator)], groupMeeting: true,
    location: 'Treffpunkt · Video mit der Gruppe',
  }))];
}

// The room id alone never grants access. Only the assigned moderator and explicitly
// invited devices that still allow the moderator may join or exchange media signals.
export async function allowedProgramme(callId: string, identities: CallIdentity[]) {
  const id = callId.slice('treff-'.length);
  if (!callId.startsWith('treff-') || !CALENDAR_ENTRY_ID_PATTERN.test(id) || !identities.length) return false;
  const organization = identities[0].organization;
  const event = await Programme.findOne({ _id: id, organization, endAt: { $gt: new Date() },
    startAt: { $lte: new Date(Date.now() + 5 * 60000) } });
  if (!event) return false;
  const moderator = String(event.moderator);
  return identities.every(person => person.organization === organization && (
    person.patient ? Boolean(person.allowsContact?.(moderator)) &&
      event.patients.some(patient => String(patient) === person.patient) :
      person.userId === moderator
  ));
}
