import { ApiError, catchAsync, User } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import Apps from './apps.model.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const visibility = {
  onDevice: z.boolean(),
  viewers: z.array(id).max(16).refine(ids => new Set(ids).size === ids.length),
};
const photo = z.string().max(1_500_000).regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/);
export const memoryWrite = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'), title: z.string().trim().min(1).max(90),
    x: z.number().min(0).max(1), y: z.number().min(0).max(1), map: photo.optional(), photo,
    voice: z.string().max(1_500_000).regex(/^data:audio\/(webm|mp4|ogg);base64,[a-zA-Z0-9+/]+=*$/),
    ...visibility,
  }).strict(),
  z.object({ action: z.literal('share'), id, ...visibility }).strict(),
  z.object({ action: z.literal('delete'), id }).strict(),
]);

// Keep all three assets out of the family mailbox, external file storage and
// home-screen/slideshow endpoints. Even a direct read repeats the visibility check.
const schema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, required: true },
  patient: { type: mongoose.Schema.Types.ObjectId, required: true },
  author: { type: mongoose.Schema.Types.ObjectId, required: true },
  viewers: [mongoose.Schema.Types.ObjectId],
  onDevice: { type: Boolean, default: false },
  title: { type: String, required: true },
  x: Number, y: Number,
  map: { type: String, select: false },
  photo: { type: String, select: false },
  voice: { type: String, select: false },
}, { timestamps: true });
schema.index({ patient: 1, organization: 1, createdAt: -1 });
export const MemoryStory = mongoose.model('MemoryStory', schema);

type Scope = { organization: string; patient: string };
type Actor = { id: string; contacts: { id: string; name: string }[] };

export function storyFilter(scope: Scope, actor: Actor | null) {
  if (!actor) return { ...scope, onDevice: true };
  return { ...scope, $or: [{ author: actor.id },
    ...(actor.contacts.some(contact => contact.id === actor.id) ? [{ viewers: actor.id }] : [])] };
}

const active = {
  status: { $nin: ['invited', 'disabled', 'revoked'] }, category: { $ne: 'patient' },
  role: { $in: ['admin', 'user'] },
};

async function companionActor(req: Request, scope: Scope): Promise<Actor> {
  const owner = req.auth?.sub;
  if (!owner) throw new ApiError(403, 'Membership required');
  const account = await User.findOne({ ...active, owner, organization: scope.organization });
  if (!account) throw new ApiError(403, 'Membership required');
  const settings = await Apps.findOne(scope).select('call.contacts');
  const contacts = (settings?.call?.contacts || []).filter(c => c.kind !== 'phone' && c.user);
  const permitted = await User.distinct('_id', {
    ...active, organization: scope.organization, _id: { $in: contacts.map(c => c.user) },
    owner: { $exists: true, $ne: null },
  });
  const allowed = new Set(permitted.map(String));
  return { id: String(account._id), contacts: contacts.filter(c => allowed.has(String(c.user)))
    .map(c => ({ id: String(c.user), name: c.name || 'Kontakt' })) };
}

export function stories(device: boolean) {
  return catchAsync(async (req: Request, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    const scope = device ? {
      organization: String(res.locals.device.organization), patient: String(res.locals.device.patient),
    } : { organization: String(res.locals.appsPatient.organization), patient: String(req.params.patientId) };
    if (!id.safeParse(scope.patient).success || !id.safeParse(scope.organization).success) {
      throw new ApiError(403, 'Assignment required');
    }
    const actor = device ? null : await companionActor(req, scope);
    const filter = storyFilter(scope, actor);
    if (req.method === 'GET') {
      if (req.params.storyId) {
        if (!id.safeParse(req.params.storyId).success) throw new ApiError(400, 'Invalid story ID');
        const story = await MemoryStory.findOne({ ...filter, _id: id.parse(req.params.storyId) })
          .select('title x y +photo +map +voice');
        if (!story) throw new ApiError(404, 'Story unavailable');
        return res.send({ title: story.title, x: story.x, y: story.y, map: story.map, photo: story.photo, voice: story.voice });
      }
      const list = await MemoryStory.find(filter).sort({ createdAt: -1 }).limit(100);
      return res.send({
        results: list.map(story => ({ id: String(story._id), title: story.title, x: story.x, y: story.y,
          ...(actor && String(story.author) === actor.id ? {
            owned: true, onDevice: story.onDevice, viewers: story.viewers.map(String),
          } : {}) })),
        ...(actor ? { contacts: actor.contacts.filter(c => c.id !== actor.id) } : {}),
      });
    }
    if (!actor) throw new ApiError(403, 'Membership required');
    const body = memoryWrite.parse(req.body);
    const own = { ...scope, author: actor.id };
    if (body.action === 'delete') {
      await MemoryStory.deleteOne({ ...own, _id: body.id });
      return res.sendStatus(204);
    }
    if (body.viewers.some(viewer => !actor.contacts.some(c => c.id === viewer))) {
      throw new ApiError(403, 'Select approved contacts only');
    }
    const access = { onDevice: body.onDevice, viewers: body.viewers };
    if (body.action === 'share') {
      const updated = await MemoryStory.updateOne({ ...own, _id: body.id }, { $set: access });
      if (!updated.matchedCount) throw new ApiError(404, 'Story unavailable');
      return res.sendStatus(204);
    }
    if (await MemoryStory.countDocuments(scope) >= 100) throw new ApiError(409, 'Story limit reached');
    const { title, photo, map, voice, x, y } = body;
    await MemoryStory.create({ ...own, ...access, title, photo, map, voice, x, y });
    return res.status(201).send({ saved: true });
  });
}
