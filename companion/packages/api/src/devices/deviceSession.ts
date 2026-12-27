import { ApiError, User, catchAsync } from '@internetderdinge/api';
import { z } from 'zod';
import { verifyDeviceKey } from './devicePairing.service.js';

const id = z.string().regex(/^[a-f\d]{24}$/);
export const sessionSchema = z.object({ id, organization: id, patient: id });

// Keep per-request checks independent of device settings and third-party APIs.
export async function deviceSession(key: unknown, claimedId?: string) {
  if (typeof key !== 'string' || !/^avmk_[a-f\d]{64}$/.test(key)) throw new ApiError(401, 'Invalid credential');
  const { device } = await verifyDeviceKey(key);
  const scope = sessionSchema.safeParse({
    id: String(device.id || device._id),
    organization: String(device.organization),
    patient: String(device.patient),
  });
  if (
    !scope.success ||
    device.kind !== 'avatarmediki' ||
    (claimedId !== undefined && claimedId !== scope.data.id && claimedId !== device.deviceId) ||
    !(await User.exists({ _id: scope.data.patient, organization: scope.data.organization }))
  ) {
    throw new ApiError(403, 'Invalid device assignment');
  }
  return scope.data;
}

export const getSession = catchAsync(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(await deviceSession(req.headers['x-device-key']));
});
