// Loaded only by the self-hosted kiosk bootstrap, never mounted as an HTTP API.
import { randomBytes } from 'node:crypto';
import { Device, Organization, User } from '@internetderdinge/api';
import { database } from '../auth/directory.js';
import DeviceCredential from './deviceCredential.model.js';
import { createDeviceApiKey, hashSecret } from './devicePairing.crypto.js';
import { deviceSession } from './deviceSession.js';

const id = () => randomBytes(12).toString('hex');

export function newProfile() {
  return { organization: id(), patient: id(), deviceId: id(), deviceApiKey: createDeviceApiKey() };
}

// The kiosk persists the generated IDs privately before the first write. A
// power loss on standalone Mongo can then be retried without a second profile.
export async function provision(
  keys: ReturnType<typeof newProfile>, hardware: string, firstName: string, lastName: string,
) {
  const { organization, patient, deviceId, deviceApiKey } = keys;
  const setup = database().collection<{ _id: string; hardware: string }>('authSetup');
  await setup.updateOne({ _id: 'bootstrap', hardware }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  if (!await Organization.exists({ _id: organization })) {
    await Organization.create({ _id: organization, kind: 'private' });
  }
  if (!await User.exists({ _id: patient, organization })) {
    await User.create({ _id: patient, organization, role: 'patient', category: 'patient',
      timezone: 'Europe/Berlin', meta: { firstName, lastName } });
  }
  if (!await Device.exists({ _id: deviceId, organization, patient, deviceId: hardware })) {
    await Device.create({ _id: deviceId, organization, patient, deviceId: hardware, kind: 'avatarmediki',
      name: 'Hallo Inge', meta: { name: 'Hallo Inge', locallyManaged: true } });
  }
  await DeviceCredential.updateOne(
    { device: deviceId, hardwareDeviceId: hardware, keyHash: hashSecret(deviceApiKey) },
    { $setOnInsert: { createdAt: new Date() } }, { upsert: true },
  );
  const scope = await deviceSession(deviceApiKey, deviceId);
  if (scope.organization !== organization || scope.patient !== patient) throw Error('Invalid local assignment');
}

// The existing one-use Better Auth enrollment binds the first approved phone
// to this installation. The grant never leaves the API process.
export async function enroll(organization: string, email: string, signup: (code: string) => Promise<void>) {
  const owner = 'home:' + organization;
  if (await database().collection('companionIdentities').findOne({ owner })) return;
  const code = randomBytes(32).toString('base64url');
  const grants = database().collection('authEnrollments');
  const grant = await grants.insertOne({
    email, owner, digest: hashSecret(code), roles: [], expiresAt: new Date(Date.now() + 60_000),
  });
  try {
    await signup(code);
  } finally {
    await grants.deleteOne({ _id: grant.insertedId });
  }
}

export async function attach(organization: string, userId: string) {
  const owner = 'home:' + organization;
  if (!await database().collection('companionIdentities').findOne({ owner, userId })) {
    throw Error('Wrong owner');
  }
  if (!await User.exists({ organization, owner })) {
    await User.create({ organization, owner, category: 'relative', role: 'admin', status: 'accept' });
  }
}
