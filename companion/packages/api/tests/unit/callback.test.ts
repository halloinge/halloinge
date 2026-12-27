import { beforeEach, describe, expect, it, vi } from 'vitest';
import { companionCallback, deviceCallback, deviceCallbackSchema } from '../../src/telephony/callback.js';

const { app, members, update, exists } = vi.hoisted(() => ({ exists: vi.fn(), app: vi.fn(), members: vi.fn(), update: vi.fn() }));
vi.mock('../../src/devices/deviceSession.js', () => ({
  deviceSession: (key: string) => {
    if (key !== 'test') throw new Error('401');
    return { id: deviceId, organization, patient };
  },
}));
vi.mock('../../src/apps/apps.model.js', () => ({ default: { findOne: app, updateOne: update } }));
vi.mock('@internetderdinge/api', () => ({
  Device: { exists }, User: { find: members }, ApiError: Error, catchAsync: (handler: unknown) => handler,
}));

const patient = '1'.repeat(24);
const organization = '2'.repeat(24);
const deviceId = '3'.repeat(24);
const anna = '4'.repeat(24);
const leo = '5'.repeat(24);
const requestId = '9ba7b77e-9825-4cf3-84fc-73bf82f590eb';
const contacts = [
  { kind: 'memo', user: anna, name: 'Anna', acceptsCallbacks: true },
  { kind: 'memo', user: leo, name: 'Leo', acceptsCallbacks: true },
  { kind: 'memo', user: 'not-selected', name: 'Alex' },
  { kind: 'phone', user: 'phone', name: 'Tom', acceptsCallbacks: true },
];
const active = [{ _id: anna, owner: 'first' }, { _id: leo, owner: 'second' }];
const request = { requestId, deviceId, recipients: [anna, leo], createdAt: new Date() };
const stub = (value: unknown) => ({ select: vi.fn().mockResolvedValue(value) });

async function invoke(owner: string | null, action?: string, patientId = patient, need?: string) {
  const handler = owner ? companionCallback : deviceCallback;
  const req = {
    headers: { 'x-device-key': 'test' },
    method: action ? 'POST' : 'GET', auth: { sub: owner }, params: { patientId: patient },
    body: owner ? { action, requestId } : { patientId, action, ...(need && { need }), ...(action === 'cancel' && { requestId }) },
  };
  const res = {
    locals: { device: { id: deviceId, organization, patient }, appsPatient: { organization } },
    set: vi.fn(), send: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn(),
  };
  await handler(req as never, res as never, vi.fn());
  return res.send.mock.calls[0]?.[0];
}

describe('callback requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exists.mockResolvedValue(true);
    app.mockReturnValue(stub({ call: { contacts }, callbackRequest: request }));
    members.mockReturnValue(stub(active));
    update.mockResolvedValue({ matchedCount: 1 });
  });
  it('separates everyday requests from existing callback permissions', async () => {
    const call = { contacts: [contacts[0], { ...contacts[1], acceptsNeeds: true, acceptsCallbacks: false }] };
    app.mockReturnValue(stub({ call }));
    expect(await invoke(null)).toMatchObject({ names: ['Anna'], needsNames: ['Leo'] });
    await invoke(null, 'request', patient, 'drink');
    const stored = update.mock.calls[0][1].$set.callbackRequest;
    expect(stored).toMatchObject({ need: 'drink', recipients: [leo] });
    app.mockReturnValue(stub({ call, callbackRequest: stored }));
    expect(await invoke('first')).toEqual({ request: null });
    expect((await invoke('second')).request.need).toBe('drink');
    expect(deviceCallbackSchema.safeParse({ patientId: patient, action: 'request', need: 'other' }).success).toBe(false);
  });
  it('scopes recipients to the assigned patient and explicitly enabled active contacts', async () => {
    app.mockReturnValueOnce(stub({ call: { contacts } }));
    await invoke(null, 'request');
    expect(app).toHaveBeenCalledWith({ patient, organization });
    expect(members).toHaveBeenCalledWith(expect.objectContaining({
      organization, _id: { $in: [anna, leo], $ne: patient }, status: { $nin: ['invited', 'disabled', 'revoked'] },
    }));
    expect(update.mock.calls[0][0]).toMatchObject({ patient, organization, callbackRequest: null });
    expect(update.mock.calls[0][1].$set.callbackRequest).toMatchObject({ deviceId, recipients: [anna, leo] });
    expect(deviceCallbackSchema.safeParse({ patientId: patient, action: 'request', recipients: [leo] }).success).toBe(false);
  });
  it('rejects a reassigned device, missing contacts and unauthorized family members', async () => {
    await expect(invoke(null, 'request', '6'.repeat(24))).rejects.toThrow('403');
    members.mockReturnValueOnce(stub([]));
    await expect(invoke(null, 'request')).rejects.toThrow('403');
    expect(await invoke('other')).toEqual({ request: null });
    await expect(invoke('other', 'claim')).rejects.toThrow('403');
    expect(update).not.toHaveBeenCalled();
  });
  it('prevents a contact added later from reading the request', async () => {
    app.mockReturnValueOnce(stub({ call: { contacts }, callbackRequest: { ...request, recipients: [leo] } }));
    expect(await invoke('first')).toEqual({ request: null });
  });
  it('atomically assigns one recipient and rejects a concurrent claim', async () => {
    await invoke('first', 'claim');
    expect(update.mock.calls[0][0]).toMatchObject({
      patient, organization, 'callbackRequest.requestId': requestId, 'callbackRequest.claimedBy': null,
      'callbackRequest.recipients': anna, 'call.contacts': { $elemMatch: { user: anna, acceptsCallbacks: true } },
    });
    expect(update.mock.calls[0][1]).toEqual({ $set: { 'callbackRequest.claimedBy': anna } });
    update.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(invoke('second', 'claim')).rejects.toThrow('409');
  });
  it('shows the name to the device and lets only the assigned contact complete the request', async () => {
    app.mockReturnValue(stub({ call: { contacts }, callbackRequest: { ...request, claimedBy: anna } }));
    expect(await invoke(null)).toMatchObject({ claimedBy: 'Anna', requestId });
    expect((await invoke('second')).request).toMatchObject({ claimedBy: 'Anna', mine: false });
    await expect(invoke('second', 'complete')).rejects.toThrow('409');
    await invoke('first', 'complete');
    expect(update.mock.calls[0][1]).toEqual({ $unset: { callbackRequest: 1 } });
  });
  it('allows another recipient to take over after revocation', async () => {
    app.mockReturnValue(stub({ call: { contacts }, callbackRequest: { ...request, claimedBy: anna } }));
    members.mockReturnValue(stub([active[1]]));
    expect(await invoke('first')).toEqual({ request: null });
    await invoke('second', 'claim');
    expect(update.mock.calls[0][0]).toMatchObject({ 'callbackRequest.claimedBy': anna });
  });
  it('clears a request if the originating device was reassigned', async () => {
    exists.mockResolvedValueOnce(false);
    expect(await invoke('first')).toEqual({ request: null });
    expect(exists).toHaveBeenCalledWith({ patient, organization, _id: deviceId, kind: 'avatarmediki' });
    expect(update).toHaveBeenCalledWith(
      { patient, organization, 'callbackRequest.requestId': requestId },
      { $unset: { callbackRequest: 1 } }
    );
  });
  it('binds withdrawal to the requesting device and current request ID', async () => {
    await invoke(null, 'cancel');
    expect(update).toHaveBeenCalledWith(
      { patient, organization, 'callbackRequest.deviceId': deviceId, 'callbackRequest.requestId': requestId },
      { $unset: { callbackRequest: 1 } }
    );
  });
});
