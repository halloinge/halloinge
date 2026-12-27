// Operator-only provisioning. Use the stable Better Auth account ID, never a
// display name, email, group role or patient ID.
import mongoose from 'mongoose';

const [action, userId, ...extra] = process.argv.slice(2);
if (!process.env.MONGODB_URL || !['grant', 'revoke'].includes(action) || extra.length ||
    !/^[0-9a-f]{24}$/.test(userId ?? '')) {
  throw new Error('Set MONGODB_URL and run node scripts/runner-admin.mjs grant|revoke <authUsers._id>');
}
await mongoose.connect(process.env.MONGODB_URL);
try {
  const db = mongoose.connection.db;
  const account = await db.collection('authUsers').findOne(
    { _id: new mongoose.Types.ObjectId(userId) }, { projection: { _id: 1 } },
  );
  if (!account) throw new Error('Unknown Better Auth account');
  const bindings = db.collection('companionIdentities');
  if (action === 'grant') {
    // Keep an existing legacy owner and any unrelated directory roles.
    await bindings.updateOne({ userId }, {
      $setOnInsert: { owner: 'local:' + userId },
      $addToSet: { roles: 'runner-admin' },
    }, { upsert: true });
  } else {
    await bindings.updateOne({ userId }, { $pull: { roles: 'runner-admin' } });
  }
  const binding = await bindings.findOne({ userId }, { projection: { roles: 1 } });
  console.log(`runner-admin ${action === 'grant' ? 'granted to' : 'removed from'} ${userId}.`);
  if (binding?.roles?.includes('admin')) console.log('The global admin role also grants runner access.');
} finally {
  await mongoose.disconnect();
}
