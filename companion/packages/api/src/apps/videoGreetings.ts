import { catchAsync, User } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import { z } from 'zod';
import Apps from './apps.model.js';
import Greeting from './videoGreeting.model.js';
import { reserveStorage, releaseStorage } from '../storageUsage/storageUsage.service.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
export const greetingParams = z.object({ greetingId: id });
export const greetingChange = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('schedule'), sendAt: z.string().datetime(),
    contentType: z.enum(['video/webm', 'video/mp4']),
    data: z.string().min(16).max(11_184_812).regex(/^[a-zA-Z0-9+/]+={0,2}$/),
  }).strict(),
  z.object({ action: z.literal('move'), id, sendAt: z.string().datetime() }).strict(),
  z.object({ action: z.literal('remove'), id }).strict(),
]);

const active = {
  status: { $nin: ['invited', 'disabled', 'revoked'] }, role: { $in: ['admin', 'user'] },
  category: { $ne: 'patient' },
};
type Contact = { user?: unknown; kind?: string; name?: string; image?: string | null };
type Scope = { organization: string; patient: string };
function senders(contacts: Contact[] = []) {
  return contacts.filter(person => person.kind !== 'phone' && person.user && person.name?.trim() &&
    person.image && /^data:image\/(jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(person.image));
}

export const manageGreetings = catchAsync(async (req: Request, res: Response) => {
  const organization = String(res.locals.appsPatient.organization);
  const scope = { organization, patient: req.params.patientId };
  if (!req.auth?.sub) return res.status(403).end();
  const user = await User.findOne({ organization, owner: req.auth.sub, ...active });
  if (!user) return res.status(403).end();
  const sender = String(user._id);
  const own = { ...scope, sender };
  res.set('cache-control', 'private, no-store');
  const app = await Apps.findOne(scope).select('call.contacts');
  const person = senders(app?.call?.contacts).find(p => String(p.user) === sender);
  if (req.method === 'GET') {
    const entries = await Greeting.find(own).sort({ sendAt: -1 }).select('sendAt');
    return res.send({ ready: Boolean(person), results: entries.map(entry => ({ id: String(entry._id), sendAt: entry.sendAt })) });
  }
  const input = greetingChange.parse(req.body);
  if (input.action === 'remove') {
    const deleted = await Greeting.findOneAndDelete({ ...own, _id: input.id });
    if (!deleted) return res.status(404).end();
    await releaseStorage(organization, deleted.size);
    return res.status(204).end();
  }
  if (!person) return res.status(403).end();
  const sendAt = new Date(input.sendAt);
  const now = new Date();
  if (sendAt <= now || +sendAt > +now + 366 * 86400000) return res.status(400).end();
  if (input.action === 'move') {
    // Atomically reject attempts to move a greeting back into private scheduling after delivery.
    const result = await Greeting.updateOne({ ...own, _id: input.id, sendAt: { $gt: now } }, { $set: { sendAt } });
    return res.status(result.matchedCount ? 204 : 409).end();
  }
  const data = Buffer.from(input.data, 'base64');
  const valid = input.contentType === 'video/mp4' ? data.subarray(4, 8).toString() === 'ftyp'
    : data.subarray(0, 4).toString('hex') === '1a45dfa3';
  if (!valid || data.length > 8 * 1024 * 1024 || data.toString('base64') !== input.data) return res.status(400).end();
  await reserveStorage(organization, data.length);
  try {
    await Greeting.create({ ...own, sendAt, contentType: input.contentType, data, size: data.length });
  } catch (error) {
    await releaseStorage(organization, data.length);
    throw error;
  }
  return res.status(201).end();
});

async function visible(scope: Scope, contacts: Contact[]) {
  const people = senders(contacts);
  if (!people.length) return null;
  const allowed = await User.find({ organization: scope.organization, ...active,
    owner: { $exists: true, $ne: null }, _id: { $in: people.map(p => p.user) } }).select('_id');
  if (!allowed.length) return null;
  return { ...scope, sender: { $in: allowed.map(user => user._id) }, sendAt: { $lte: new Date() } };
}

export async function dueGreetings(scope: Scope, contacts: Contact[] = []) {
  const filter = await visible(scope, contacts);
  if (!filter) return [];
  const entries = await Greeting.find(filter).sort({ sendAt: -1 }).limit(20);
  return entries.flatMap(entry => {
    const person = senders(contacts).find(p => String(p.user) === String(entry.sender));
    return person ? [{ kind: 'greeting', id: String(entry._id), contentType: entry.contentType, size: entry.size,
      createdAt: entry.sendAt.toISOString(), senderName: person.name, poster: person.image }] : [];
  });
}

export const readGreeting = catchAsync(async (req: Request, res: Response) => {
  const { organization, patient } = res.locals.device;
  if (!patient || !organization) return res.status(404).end();
  const app = await Apps.findOne({ organization, patient }).select('call.contacts');
  const filter = await visible({ organization, patient }, app?.call?.contacts || []);
  const entry = filter && await Greeting.findOne({ ...filter, _id: req.params.greetingId }).select('+data');
  if (!entry?.data) return res.status(404).end();
  return res.set('cache-control', 'private, no-store').set('x-content-type-options', 'nosniff')
    .type(entry.contentType).send(Buffer.from(entry.data));
});
