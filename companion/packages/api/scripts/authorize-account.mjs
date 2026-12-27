// Run only after verifying the person and their legacy owner ID out of band.
import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';

const [email, owner, ...roles] = process.argv.slice(2);
if (
  !process.env.MONGODB_URL ||
  !/^\S+@\S+\.\S+$/.test(email || '') ||
  !/^[a-zA-Z0-9_-]+\|[^\s]+$/.test(owner || '') ||
  roles.some((role) => !['admin', 'debug', 'ai'].includes(role))
) {
  throw new Error('Provide MONGODB_URL and pass email, legacy owner and optional roles (admin, debug, ai)');
}
await mongoose.connect(process.env.MONGODB_URL);
try {
  const db = mongoose.connection.db;
  const normalized = email.toLowerCase();
  if (!(await db.collection('users').findOne({ owner }))) throw new Error('Unknown legacy owner');
  if (await db.collection('companionIdentities').findOne({ owner })) throw new Error('Owner already linked');
  if (await db.collection('authUsers').findOne({ email: normalized })) throw new Error('Account already exists');
  const code = randomBytes(32).toString('base64url');
  await db.collection('authEnrollments').updateOne(
    { owner },
    {
      $set: {
        email: normalized,
        roles,
        digest: createHash('sha256').update(code).digest('hex'),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    },
    { upsert: true },
  );
  // This is the only copy of the code. Never send it to application logs.
  process.stdout.write(code + '\n');
} finally {
  await mongoose.disconnect();
}
