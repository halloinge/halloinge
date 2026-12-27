import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authenticateCall } from '../../src/routes/v1/callIdentity.js';

const { verify, auth, exists, findOne, select } = vi.hoisted(() => ({
  select: vi.fn(),
  verify: vi.fn(),
  auth: vi.fn(),
  exists: vi.fn(),
  findOne: vi.fn(),
}));
vi.mock('../../src/apps/apps.model.js', () => ({ default: { findOne: () => ({ select }) } }));
vi.mock('../../src/devices/devicePairing.service.js', () => ({ verifyDeviceKey: verify }));
vi.mock('../../src/routes/v1/companionSync.ws.js', () => ({ runCompanionAuth: auth }));
vi.mock('@internetderdinge/api', () => ({ User: { exists, findOne }, ApiError: Error, catchAsync: (fn: unknown) => fn }));

const organization = '1'.repeat(24);
const patient = '2'.repeat(24);
const deviceId = '3'.repeat(24);
const request = { url: '/v1/calls?userId=someone' } as any;
const user = { token: 'test', organization };
const device = { deviceToken: 'avmk_' + 'a'.repeat(64), deviceId };

describe('call identity', () => {
  beforeEach(() => {
    select.mockResolvedValue({ call: { contacts: [{ user: 'allowed' }, { kind: 'phone', user: 'phone' }] } });
    auth.mockResolvedValue({ sub: 'subject', exp: Date.now() / 1000 + 60 });
    findOne.mockResolvedValue({ _id: patient, role: 'onlyself' });
    exists.mockResolvedValue({ _id: patient });
    verify.mockResolvedValue({ device: { id: deviceId, kind: 'avatarmediki', patient, organization } });
  });

  it('checks membership in the requested organization and detects removal', async () => {
    const identity = await authenticateCall(request, user);
    expect(identity).toMatchObject({ userId: patient, patient, organization });
    expect(findOne).toHaveBeenCalledWith(expect.objectContaining({ owner: 'subject', organization }));
    exists.mockResolvedValueOnce(null);
    expect(await identity.valid()).toBe(false);
    findOne.mockResolvedValueOnce(null);
    await expect(authenticateCall(request, user)).rejects.toThrow();
  });

  it('rejects expired tokens and sessions that expire during a call', async () => {
    vi.useFakeTimers();
    try {
      const identity = await authenticateCall(request, user);
      vi.advanceTimersByTime(65_000);
      expect(await identity.valid()).toBe(false);
      await expect(authenticateCall(request, user)).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it('requires a valid device and patient, and rechecks revocation', async () => {
    const identity = await authenticateCall(request, device);
    expect(identity).toMatchObject({ userId: 'device.' + deviceId, organization, patient });
    expect(identity.allowsContact?.('allowed')).toBe(true);
    expect(identity.allowsContact?.('phone')).toBe(false);
    select.mockResolvedValueOnce(null);
    expect(await identity.valid()).toBe(true);
    expect(identity.allowsContact?.('allowed')).toBe(false);
    await expect(authenticateCall(request, { ...device, deviceId: patient })).rejects.toThrow();
    exists.mockResolvedValueOnce(null);
    await expect(authenticateCall(request, device)).rejects.toThrow();
    verify.mockRejectedValueOnce(new Error('Revoked'));
    await expect(identity.valid()).rejects.toThrow();
  });
});
