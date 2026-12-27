// Local rehearsal with a new mongod, independent of all application .env files.
import { randomBytes } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, cp, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { strict as assert } from 'node:assert';
import mongoose from 'mongoose';

const apiDirectory = fileURLToPath(new URL('../', import.meta.url));
const directory = await mkdtemp(join(tmpdir(), 'inge-restore-'));
const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const source = 'inge-e2e-' + randomBytes(8).toString('hex');
const uri = 'mongodb://127.0.0.1:' + port + '/';
const mongod = spawn(
  'mongod',
  [
    '--bind_ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--dbpath',
    directory,
    '--logpath',
    join(directory, 'mongodb.log'),
    '--nounixsocket',
  ],
  { stdio: 'ignore' }
);
const exited = once(mongod, 'exit');
try {
  const client = await mongoose.connect(uri + source, { serverSelectionTimeoutMS: 10000 });
  assert.equal(mongod.exitCode, null);
  const db = client.connection.db;
  const file = 'example.txt';
  const media = join(directory, 'media');
  await mkdir(media);
  await writeFile(join(media, file), 'synthetic media');
  const example = { title: 'Synthetic appointment', file };
  await db.collection('examples').insertOne({ ...example });
  const archive = '--archive=' + join(directory, 'dump.archive');
  execFileSync('mongodump', ['--uri=' + uri + source, archive, '--quiet']);
  await cp(media, join(directory, 'backup'), { recursive: true });
  const restored = source + '-restored';
  execFileSync('mongorestore', [
    '--uri=' + uri,
    archive,
    '--nsFrom=' + source + '.*',
    '--nsTo=' + restored + '.*',
    '--stopOnError',
    '--quiet',
  ]);
  await cp(join(directory, 'backup'), join(directory, 'restored'), { recursive: true });
  const result = await client.connection
    .useDb(restored)
    .collection('examples')
    .findOne({}, { projection: { _id: 0 } });
  assert.deepEqual(result, example);
  assert.equal(await readFile(join(directory, 'restored', result.file), 'utf8'), 'synthetic media');
  console.log('Verified a synthetic database and media restore to separate targets.');
  if (process.argv.includes('--test-web')) {
    execFileSync('yarn', ['workspace', '@avatarmediki/companion-web', 'test:e2e', '--project=setup', '--project=chromium', '--max-failures=3'], {
      cwd: apiDirectory,
      env: { ...process.env, PLAYWRIGHT_USE_LOCAL_API: '1', PLAYWRIGHT_CLEANUP_VIA_API: '1', PLAYWRIGHT_MONGODB_URL: uri + source },
      stdio: 'inherit',
    });
  }
  if (process.argv.includes('--test-sessions')) {
    execFileSync('yarn', ['vitest', 'run', 'tests/integration/deviceSession.test.ts', 'tests/integration/runnerBootstrap.test.ts'], {
      cwd: apiDirectory,
      env: { ...process.env, RUN_LOCAL_SESSION_TESTS: '1', MONGODB_URL: uri + 'inge-e2e-' + randomBytes(8).toString('hex'), NODE_ENV: 'test' },
      stdio: 'inherit',
    });
    execFileSync('yarn', ['vitest', 'run', 'tests/integration/marketplace.test.ts'], {
      cwd: apiDirectory,
      env: {
        ...process.env,
        RUN_LOCAL_MARKETPLACE_TESTS: '1',
        MONGODB_URL: uri + source.replace('inge-e2e-', 'inge-marketplace-'),
        NODE_ENV: 'test',
      },
      stdio: 'inherit',
    });
  }
} finally {
  await mongoose.disconnect();
  mongod.kill('SIGTERM');
  await exited;
  await rm(directory, { recursive: true, force: true });
}
