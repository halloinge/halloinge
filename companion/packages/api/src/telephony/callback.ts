import { randomUUID } from 'node:crypto';
import { ApiError, catchAsync, Device, User } from '@internetderdinge/api';
import { z } from 'zod';
import Apps from '../apps/apps.model.js';
import { notifyContacts } from '../notifications/mobilePush.js';
import { deviceSession } from '../devices/deviceSession.js';

export const deviceCallbackSchema = z.discriminatedUnion('action', [
  z.object({ patientId: z.string().regex(/^[a-f0-9]{24}$/i), action: z.literal('request'), need: z.enum(['callback', 'drink', 'company', 'help']).optional() }).strict(),
  z.object({ patientId: z.string().regex(/^[a-f0-9]{24}$/i), action: z.literal('cancel'), requestId: z.string().uuid() }).strict(),
]);
export const companionCallbackSchema = z.object({
  action: z.enum(['claim', 'complete']),
  requestId: z.string().uuid(),
}).strict();

type Scope = { organization: string; patient: string };

async function readCallback(scope: Scope, newNeed = 'callback') {
  const app = await Apps.findOne(scope)
    .select('call.contacts.kind call.contacts.user call.contacts.name call.contacts.acceptsCallbacks call.contacts.acceptsNeeds +callbackRequest');
  const need = app?.callbackRequest?.need ?? newNeed;
  const permission = need === 'callback' ? 'acceptsCallbacks' : 'acceptsNeeds';
  const selected = (app?.call?.contacts || []).filter(
    contact => contact.kind === 'memo' && contact.user && (contact.acceptsCallbacks === true || contact.acceptsNeeds === true)
  );
  // A contact can lose access after the original request. Check the directory and
  // membership on every read and keep newly added contacts out of an old request.
  const active = selected.length ? await User.find({
    organization: scope.organization, _id: { $in: selected.map(contact => contact.user), $ne: scope.patient },
    status: { $nin: ['invited', 'disabled', 'revoked'] }, category: { $ne: 'patient' },
    role: { $nin: ['patient', 'onlyself'] }, owner: { $exists: true, $ne: null },
  }).select('_id owner') : [];
  const all = active.flatMap(user => {
    const id = String(user._id);
    const contact = selected.find(item => String(item.user) === id);
    return contact && user.owner ? [{ id, owner: user.owner, name: contact.name,
      acceptsCallbacks: contact.acceptsCallbacks === true, acceptsNeeds: contact.acceptsNeeds === true }] : [];
  });
  const contacts = all.filter(contact => contact[permission]);
  let request = app?.callbackRequest;
  // A device can be removed or reassigned while a request is pending.
  // Never direct the family to a device now assigned to somebody else.
  if (request && !(await Device.exists({ ...scope, _id: request.deviceId, kind: 'avatarmediki' }))) {
    await Apps.updateOne({ ...scope, 'callbackRequest.requestId': request.requestId }, { $unset: { callbackRequest: 1 } });
    request = undefined;
  }
  const recipients = contacts.filter(contact => request?.recipients.some(id => String(id) === contact.id));
  const caller = recipients.find(contact => contact.id === String(request?.claimedBy));
  return { contacts, request, recipients, caller, all, permission };
}

function checkWrite(matchedCount: number) {
  if (!matchedCount) throw new ApiError(409, 'Callback changed. Refresh and retry.');
}

export const deviceCallback = catchAsync(async (req, res) => {
  const device = await deviceSession(req.headers['x-device-key']);
  const scope = { patient: device.patient, organization: device.organization };
  const action = req.method === 'GET' ? null : deviceCallbackSchema.parse(req.body);
  const need = action?.action === 'request' ? action.need ?? 'callback' : 'callback';
  const { contacts, request, caller, recipients, all } = await readCallback(scope, need);
  const own = request && String(request.deviceId) === String(device.id);
  res.set('cache-control', 'private, no-store');
  if (!action) {
    return res.send({
      enabled: all.some(c => c.acceptsCallbacks) || Boolean(own),
      needsNames: all.filter(c => c.acceptsNeeds).map(c => c.name),
      need: own ? request.need ?? 'callback' : null,
      names: (request ? recipients : contacts).map(contact => contact.name),
      requestId: own ? request.requestId : null,
      claimedBy: own ? caller?.name || null : null,
      otherDevice: Boolean(request && !own),
    });
  }
  if (action.patientId !== scope.patient) throw new ApiError(403, 'Patient assignment changed');
  if (action.action === 'request') {
    if (!contacts.length) throw new ApiError(403, 'No permitted contact');
    if (request) throw new ApiError(409, 'Request already pending');
    const requestId = randomUUID();
    const result = await Apps.updateOne(
      { ...scope, callbackRequest: null, 'call.contacts': { $elemMatch: {
        kind: 'memo', [need === 'callback' ? 'acceptsCallbacks' : 'acceptsNeeds']: true, user: { $in: contacts.map(contact => contact.id) },
      } } },
      { $set: { callbackRequest: { need, requestId, deviceId: device.id,
        recipients: contacts.map(contact => contact.id), createdAt: new Date() } } }
    );
    checkWrite(result.matchedCount);
    // Re-check the saved recipients, current permissions and device assignment.
    // The device request succeeds independently of push availability.
    void readCallback(scope).then(current => {
      if (current.request?.requestId === requestId && !current.caller) {
        return notifyContacts(current.recipients.map(contact => String(contact.owner)));
      }
    }).catch(() => undefined);
  } else {
    const result = await Apps.updateOne(
      { ...scope, 'callbackRequest.deviceId': device.id, 'callbackRequest.requestId': action.requestId },
      { $unset: { callbackRequest: 1 } }
    );
    checkWrite(result.matchedCount);
  }
  return res.status(204).end();
});

export const companionCallback = catchAsync(async (req, res) => {
  const scope = { patient: req.params.patientId, organization: String(res.locals.appsPatient.organization) };
  const { request, caller, recipients, permission } = await readCallback(scope);
  const member = recipients.find(contact => contact.owner === req.auth?.sub);
  res.set('cache-control', 'private, no-store');
  if (!request || !member) {
    if (req.method === 'GET') return res.send({ request: null });
    throw new ApiError(403, 'Not a callback recipient');
  }
  if (req.method === 'GET') {
    return res.send({ request: {
      need: request.need ?? 'callback', requestId: request.requestId, deviceId: String(request.deviceId), createdAt: request.createdAt,
      claimedBy: caller?.name || null, mine: caller?.id === member.id,
    } });
  }
  const action = companionCallbackSchema.parse(req.body);
  if (action.requestId !== request.requestId || (action.action === 'claim' ? Boolean(caller) : caller?.id !== member.id)) {
    throw new ApiError(409, 'Callback already assigned or unclaimed');
  }
  // Compare-and-swap prevents concurrent claims, late completions and rights
  // removed between lookup and write. A revoked caller can be replaced.
  const result = await Apps.updateOne({
    ...scope, 'callbackRequest.requestId': action.requestId,
    'callbackRequest.recipients': member.id,
    'callbackRequest.claimedBy': request.claimedBy ?? null,
    'call.contacts': { $elemMatch: { kind: 'memo', user: member.id, [permission]: true } },
  }, action.action === 'claim' ? { $set: { 'callbackRequest.claimedBy': member.id } } : { $unset: { callbackRequest: 1 } });
  checkWrite(result.matchedCount);
  return res.status(204).end();
});
