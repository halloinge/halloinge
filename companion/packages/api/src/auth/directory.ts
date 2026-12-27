import mongoose from 'mongoose';
const ObjectId = mongoose.Types.ObjectId;

// Owner IDs are business keys. Existing owners are linked explicitly by an
// operator, never by matching email, display name or an external claim.
export function database() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Identity database unavailable');
  return db;
}

export const rolesClaim = 'https://halloinge.com/roles';

export async function identity(id: string) {
  const binding = await database().collection('companionIdentities').findOne({ userId: id });
  return { sub: binding?.owner || 'local:' + id, roles: (binding?.roles ?? []) as string[] };
}

export async function prepareDirectory() {
  const db = database();
  await Promise.all([
    db.collection('authEnrollments').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('authEnrollments').createIndex({ owner: 1 }, { unique: true }),
    db.collection('authEnrollments').createIndex({ email: 1 }, { unique: true }),
    db.collection('openHealthPreviews').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('openHealthPreviews').createIndex({ owner: 1, patient: 1, organization: 1, base: 1 }, { unique: true }),
    db.collection('marketplaceInstallations').createIndex({ organization: 1, patient: 1, appId: 1 }, { unique: true }),
    db.collection('companionIdentities').createIndex({ owner: 1 }, { unique: true }),
    db.collection('companionIdentities').createIndex({ userId: 1 }, { unique: true }),
    db.collection('authUsers').createIndex({ email: 1 }, { unique: true }),
    db.collection('authAccounts').createIndex({ providerId: 1, accountId: 1 }, { unique: true }),
    db.collection('authSessions').createIndex({ token: 1 }, { unique: true }),
    db.collection('authSessions').createIndex({ userId: 1 }),
    db.collection('mobilePush').createIndex({ token: 1 }, { unique: true }),
    db.collection('mobilePush').createIndex({ owner: 1 }),
    db.collection('mobilePush').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('authSessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('authVerifications').createIndex({ identifier: 1 }),
    db.collection('authVerifications').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
}

function profile(user: Record<string, any>, owner: string) {
  // Explicit projection for shared organization listings. Never copy sessions,
  // secrets, role bindings or account credentials into a profile.
  const meta = user.preferences ?? {};
  return {
    user_id: owner,
    email: user.email,
    email_verified: user.emailVerified,
    name: user.name,
    given_name: meta.first_name,
    family_name: meta.last_name,
    app_metadata: { first_name: meta.first_name, last_name: meta.last_name, language: meta.language },
  };
}

export async function getUsersByIds(ids: string[]) {
  const db = database();
  const owners = [...new Set(ids.filter((id) => typeof id === 'string' && id))];
  if (!owners.length) return { data: [] };
  const local = owners.filter((id) => /^local:[a-f0-9]{24}$/.test(id)).map((id) => id.slice(6));
  const links = await db
    .collection('companionIdentities')
    .find({
      $or: [{ owner: { $in: owners } }, { userId: { $in: local } }],
    })
    .toArray();
  const byId = new Map(links.map((link) => [link.userId, link.owner]));
  const keys = [...new Set([...local, ...byId.keys()])].map((id) => new ObjectId(id));
  const users = await db
    .collection('authUsers')
    .find({ _id: { $in: keys } })
    .toArray();
  const data = users.flatMap((user) => {
    const owner = byId.get(String(user._id)) ?? 'local:' + user._id;
    return owners.includes(owner) ? [profile(user, owner)] : [];
  });
  return { data };
}

export async function getUserById(id: string) {
  return (await getUsersByIds([id])).data[0];
}

export async function getUserIdByEmail(email: string) {
  const user = await database().collection('authUsers').findOne({ email: email.toLowerCase().trim() });
  return user ? [profile(user, (await identity(String(user._id))).sub)] : [];
}

async function ownProfile(owner: string) {
  const result = await getUserById(owner);
  if (!result) throw Object.assign(new Error('Account unavailable'), { statusCode: 404 });
  const user = await database().collection('authUsers').findOne({ email: result.email });
  return {
    ...result,
    app_metadata: user?.preferences ?? {},
    identities: [{ isSocial: false }],
    multifactor: user?.twoFactorEnabled ? ['totp'] : [],
  };
}

async function update(owner: string, patch: Record<string, any>) {
  const current = await ownProfile(owner);
  const fields: Record<string, string | boolean> = {};
  const prefs = patch.app_metadata ?? {};
  for (const key of ['language', 'colorscheme', 'debug', 'demo']) {
    if (['boolean', 'string'].includes(typeof prefs[key])) fields['preferences.' + key] = prefs[key];
  }
  if (patch.email && patch.email !== current.email) {
    throw new Error('Email changes require verification');
  }
  if (patch.given_name) fields['preferences.first_name'] = patch.given_name;
  if (patch.family_name) fields['preferences.last_name'] = patch.family_name;
  if (Object.keys(fields).length) {
    await database().collection('authUsers').updateOne({ email: current.email }, { $set: fields });
  }
  return ownProfile(owner);
}

const unavailable = async (): Promise<never> => {
  throw Object.assign(new Error('Use Better Auth account management'), { statusCode: 410 });
};

// Compatibility exports required by @internetderdinge/api 1.229.44. No remote
// identity client is created. MFA is only available via the password-gated plugin.
export const auth0 = {
  users: { get: ownProfile, update, delete: unavailable },
  getUsersByEmail: getUserIdByEmail,
};
export const avatar = getUserById;
export const mfaEnrollAccount = unavailable;
export const mfaDisableAccount = unavailable;
export const sendVerificationEmail = unavailable;
export async function getAuth0Token() {
  if (!process.env.IOT_API_TOKEN || !process.env.IOT_API_URL?.startsWith('https://')) return unavailable();
  return process.env.IOT_API_TOKEN;
}
export default { auth0, getUsersByIds, getUserIdByEmail, getUserById, sendVerificationEmail };
