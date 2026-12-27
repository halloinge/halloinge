import Apps from '../../apps/apps.model.js';
import type { Request } from 'express';
import { User } from '@internetderdinge/api';
import { deviceSession } from '../../devices/deviceSession.js';
import { runCompanionAuth } from './companionSync.ws.js';

const id = /^[a-f\d]{24}$/;
const denied = () => new Error('Invalid call identity');

export type CallIdentity = {
  userId: string;
  organization: string;
  patient: string | null;
  allowsContact?: (userId: string) => boolean;
  valid: () => Promise<boolean>;
};

export async function authenticateCall(request: Request, message: Record<string, unknown>): Promise<CallIdentity> {
  const { deviceToken, deviceId, token, organization } = message;
  if (typeof deviceToken === 'string') {
    if (token !== undefined || typeof deviceId !== 'string' || !deviceId) throw denied();
    let contacts = new Set<string>();
    const resolveDevice = async () => {
      const session = await deviceSession(deviceToken, deviceId);
      const settings = await Apps.findOne({ patient: session.patient, organization: session.organization }).select(
        'call.contacts.kind call.contacts.user'
      );
      contacts = new Set(
        (settings?.call?.contacts || [])
          .filter((contact) => contact.kind !== 'phone' && contact.user)
          .map((contact) => String(contact.user))
      );
      return { userId: 'device.' + session.id, organization: session.organization, patient: session.patient };
    };
    const identity = await resolveDevice();
    return {
      ...identity,
      allowsContact: (userId) => contacts.has(userId),
      valid: async () => {
        const current = await resolveDevice();
        return (
          current.userId === identity.userId &&
          current.organization === identity.organization &&
          current.patient === identity.patient
        );
      },
    };
  }

  if (typeof token !== 'string' || !token.trim() || typeof organization !== 'string' || !id.test(organization))
    throw denied();
  const { sub, exp } = await runCompanionAuth(request, token);
  if (!Number.isFinite(exp) || exp * 1000 <= Date.now()) throw denied();
  // Query membership locally so each relay can also check for revoked rights.
  const membership = { owner: sub, organization, status: { $nin: ['invited', 'disabled', 'revoked'] } };
  const user = await User.findOne(membership);
  if (!user || !id.test(String(user._id))) throw denied();
  const userId = String(user._id);
  return {
    userId,
    organization,
    patient: user.role === 'onlyself' || user.role === 'patient' ? userId : null,
    valid: async () =>
      Date.now() < exp * 1000 && Boolean(await User.exists({ ...membership, _id: user._id, role: user.role })),
  };
}
