import { ApiError, Device, User, isAdmin } from '@internetderdinge/api';
import type { Request } from 'express';
import { rolesClaim } from '../auth/directory.js';
import DeviceCredential from '../devices/deviceCredential.model.js';
import { deviceSession } from '../devices/deviceSession.js';
import { imageManagementConfigured } from './runner.js';

export type Scope = { organization: string; patient: string };
export type Actor = Scope & (
  | { surface: 'companion'; id: string; canManage: boolean }
  | { surface: 'device'; id: string }
);

export const objectId = /^[a-f0-9]{24}$/;
const active = { $nin: ['invited', 'disabled', 'revoked', 'deleted'] };
const denied = () => new ApiError(403, 'Kein Zugriff auf diese Apps.');

async function patientScope(patient: string): Promise<Scope> {
  if (!objectId.test(patient)) throw new ApiError(400, 'Ungültige Personen-ID.');
  const person = await User.findOne({
    _id: patient, status: active,
    $or: [{ category: 'patient' }, { category: null, role: 'patient' }],
  }).select('organization');
  if (!person?.organization) throw denied();
  return { patient, organization: String(person.organization) };
}

// auth() authenticates a credential. Management is a separate, local decision.
export async function companionActor(req: Request, patient: string) {
  const identity = req.auth;
  if (!identity?.sub || identity.type !== 'session') throw denied();
  const scope = await patientScope(patient);
  if (isAdmin(identity)) return { ...scope, surface: 'companion' as const, id: identity.sub, canManage: true };
  const user = await User.findOne({ organization: scope.organization, owner: identity.sub, status: active });
  if (!user?.role || !['admin', 'user', 'onlyself', 'patient'].includes(user.role)) throw denied();
  if (['onlyself', 'patient'].includes(user.role) && String(user._id) !== patient) throw denied();
  return { ...scope, surface: 'companion' as const, id: identity.sub, canManage: user.role === 'admin' };
}

// Global roles come from the server's identity directory. A group's admin
// role alone must never authorize changes shared by every tenant on a runner.
export function canManageImages(req: Request, actor: Actor) {
  const roles = req.auth?.[rolesClaim];
  return actor.surface === 'companion' && actor.canManage && req.auth?.type === 'session' &&
    actor.id === req.auth.sub && Array.isArray(roles) && (roles.includes('runner-admin') || roles.includes('admin')) &&
    imageManagementConfigured();
}

export async function imageOperator(req: Request, patient: string) {
  const actor = await companionActor(req, patient);
  if (!canManageImages(req, actor)) throw denied();
  return actor;
}

export async function deviceActor(req: Request): Promise<Actor> {
  const session = await deviceSession(req.headers['x-device-key']);
  const scope = await patientScope(session.patient);
  if (session.organization !== scope.organization) throw denied();
  return { ...scope, surface: 'device', id: session.id };
}

// Check both current assignment and pairing. A grant is never a wildcard.
export async function validateGrants({ organization, patient }: Scope, deviceIds: string[]) {
  if (!deviceIds.length) return;
  const [assigned, paired] = await Promise.all([
    Device.countDocuments({ _id: { $in: deviceIds }, organization, patient, kind: 'avatarmediki' }),
    DeviceCredential.countDocuments({ device: { $in: deviceIds }, revokedAt: null }),
  ]);
  if (assigned !== deviceIds.length || paired !== deviceIds.length) {
    throw new ApiError(403, 'Nur gekoppelte Geräte dieser Person können freigegeben werden.');
  }
}
