import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { ApiError, devicesService } from '@internetderdinge/api';
import DeviceCredential from '../devices/deviceCredential.model.js';
import Remote from './remote.model.js';

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function remoteConfig() {
  const domain = process.env.HA_REMOTE_DOMAIN || '';
  const secret = process.env.HA_REMOTE_GRANT_KEY || '';
  const labels = domain.split('.');
  const topLevel = labels.pop() ?? '';
  const validDomain = domain.length <= 253 && labels.length > 0 && /^[a-z]{2,63}$/.test(topLevel) &&
    labels.every((label) => /^[a-z0-9-]{1,63}$/.test(label) && !label.startsWith('-') && !label.endsWith('-'));
  if (!validDomain || !/^[a-f0-9]{64}$/.test(secret)) {
    throw new ApiError(503, 'Home-Assistant-Fernzugriff ist auf dem Server noch nicht eingerichtet.');
  }
  return { domain, key: Buffer.from(secret, 'hex') };
}

export async function deviceBinding(deviceId: string) {
  if (!/^[a-f0-9]{24}$/.test(deviceId)) throw new ApiError(404, 'Device not found');
  const device: any = await devicesService.getById(deviceId);
  const credential = await DeviceCredential.findOne({ device: deviceId, revokedAt: null });
  if (!device || device.kind !== 'avatarmediki' || !device.patient || !device.organization || !credential) {
    throw new ApiError(409, 'Ein gekoppeltes Gerät mit Patientenzuordnung ist erforderlich.');
  }
  return { patient: String(device.patient), organization: String(device.organization), credentialHash: credential.keyHash };
}

export async function activeRemote(deviceId: string) {
  const binding = await deviceBinding(deviceId);
  const remote = await Remote.findOne({ device: deviceId, enabled: true, ...binding });
  if (!remote) throw new ApiError(403, 'Home-Assistant-Fernzugriff ist deaktiviert.');
  return remote;
}

export async function provisionRemote(deviceId: string) {
  remoteConfig();
  const binding = await deviceBinding(deviceId);
  const token = randomBytes(32).toString('hex');
  await Remote.findOneAndUpdate(
    { device: deviceId },
    {
      $set: { ...binding, tokenHash: digest(token), enabled: true },
    },
    { upsert: true }
  );
  return { deviceId, tunnelKey: token };
}

export function encryptGrant(payload: object) {
  const { key } = remoteConfig();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('omat-ha-grant-v1'));
  return Buffer.concat([iv, cipher.update(JSON.stringify(payload)), cipher.final(), cipher.getAuthTag()]).toString(
    'base64url'
  );
}
