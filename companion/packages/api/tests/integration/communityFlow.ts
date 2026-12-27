import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { expect, vi } from 'vitest';
import { config } from '@internetderdinge/api';
import { database } from '../../src/auth/directory.js';
import { hashSecret } from '../../src/devices/devicePairing.crypto.js';
import type { AppPackage } from '../../src/marketplace/packages.js';

// Uses the real publisher CLI, store endpoints, paired Express proxy and database.
// Stub GitHub only. Optionally run the actual two-process runner and Docker jobs.
export async function communityFlow(
  api: ReturnType<typeof request>, device: ReturnType<typeof request>, base: string,
  auth: { authorization: string }, paired: { 'x-device-key': string }, deviceIds: string[],
) {
  const root = fileURLToPath(new URL('../../../../../', import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), 'omat-issuer-'));
  const cli = (script: string, ...args: string[]) =>
    execFileSync(process.execPath, [join(root, script), ...args], { cwd: folder, stdio: 'pipe' });
  const image = 'ghcr.io/omat-example/counter@sha256:' + 'b'.repeat(64);
  const github = 'https://api.github.com/repos/omat-example/counter/releases/';
  const repository = 'omat-example/counter';
  const token = randomBytes(32).toString('hex');
  const nativeFetch = globalThis.fetch;
  let runner: { url: string; close(): Promise<void> } | undefined;
  try {
    const imageId = process.env.OMAT_TEST_DOCKER_IMAGE;
    if (imageId) {
      const adapter = await import('../../../../../tools/omat-runner/test/local.mjs');
      runner = await adapter.startTestRunner({ image, imageId, socket: process.env.OMAT_TEST_DOCKER_SOCKET, token });
    }
    const runnerUrl = runner?.url ?? 'http://fixture.invalid';
    vi.stubEnv('OMAT_RUNNER_URL', runnerUrl);
    vi.stubEnv('OMAT_RUNNER_TOKEN', token);
    const tool = 'tools/omat-release.mjs';
    cli('apps/examples/community-counter/build.mjs', image, 'draft.omat');
    cli(tool, 'keygen', 'publisher.key');
    const publish = (name: string, key = 'publisher.key') => {
      cli(tool, 'sign', repository, 'draft.omat', key, name);
      return JSON.parse(readFileSync(join(folder, name, 'omat-release.json'), 'utf8'));
    };
    let release = publish('initial');
    let ready = false;
    let revokeDuringRun = false;
    let revokeDuringApproval: (() => void) | undefined;
    vi.stubGlobal('fetch', async (input: string | URL | Request, options: RequestInit = {}) => {
      const url = String(input);
      if (url === github + 'latest' || url === github + 'tags/' + release.tag) {
        return Response.json({ tag_name: release.tag, draft: false, prerelease: false,
          assets: [{ id: 21, name: 'omat-release.json', size: 4096 }] });
      }
      if (url === github + 'assets/21') {
        revokeDuringApproval?.();
        return Response.json(release);
      }
      if (url.startsWith(runnerUrl + '/')) {
        if (!ready) return new Response(null, { status: 403 });
        if (revokeDuringRun && url.endsWith('/run')) {
          revokeDuringRun = false;
          await api.patch(path).set(auth).send({ deviceIds: [] }).expect(200);
        }
        if (runner) return nativeFetch(input, options);
        const body = JSON.parse(String(options.body));
        if (body.image !== image) return new Response(null, { status: 403 });
        if (!url.endsWith('run')) return Response.json({ ready: true });
        const { state, payload } = body.input;
        const count = (state?.count ?? 0) + (payload.action === 'increment' ? 1 : 0);
        return Response.json({ result: { count }, state: { count } });
      }
      if (!url.startsWith('http://127.0.0.1:')) throw new Error('Unexpected request');
      return nativeFetch(input, options);
    });
    const path = base + '/community.wasserglaeser';
    const endpoint = '/api/device-pairing/marketplace';
    const preview = () => api.post(base + '/github/preview').set(auth).send({ repository });
    const install = (github: unknown) => api.put(path).set(auth).send({ github, deviceIds });
    const blocked = (await preview().expect(200)).body;
    expect(blocked.backendAvailable).toBe(false);
    await install(blocked.github).expect(403);
    await api.put(path).set(auth).send({ package: blocked.package, deviceIds }).expect(400);

    // Exercise the real persistent control plane without starting a Docker job.
    const { createService } = await import('../../../../../tools/omat-runner/service.mjs');
    const adminToken = randomBytes(32).toString('hex');
    const fixed = 'ghcr.io/house/fixed@sha256:' + 'c'.repeat(64);
    const server = createService({ token, adminToken, images: new Set([fixed]), approvalsDir: folder }, {});
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing test runner');
      vi.stubEnv('OMAT_RUNNER_URL', 'http://127.0.0.1:' + address.port);
      vi.stubEnv('OMAT_RUNNER_ADMIN_TOKEN', adminToken);
      const db = database();
      const account = await db.collection('authUsers').findOne({ email: 'admin@example.invalid' });
      const userId = String(account!._id);
      const role = (action: 'grant' | 'revoke') =>
        execFileSync(process.execPath, [join(root, 'companion/packages/api/scripts/runner-admin.mjs'), action, userId],
          { cwd: folder, env: { MONGODB_URL: config.mongoose.url }, stdio: 'pipe' });
      const control = base + '/runner/';
      const approval = { image, github: blocked.github };
      const approve = (body: object) => api.post(control + 'approve').set(auth).send(body);
      const revoke = (image: string) => api.post(control + 'revoke').set(auth).send({ image });
      const list = () => api.get(control + 'images').set(auth);
      await list().expect(403);
      await approve(approval).expect(403);
      await revoke(image).expect(403);
      role('grant');
      expect((await api.get(base).set(auth).expect(200)).body.canManageImages).toBe(true);
      const key = randomBytes(32).toString('hex');
      await db.collection('tokens').insertOne({ owner: 'local:' + userId, value: hashSecret(key) });
      await api.get(control + 'images').set('x-api-key', key).expect(403);
      await api.post(control + 'approve').set(paired).send(approval).expect(401);
      await approve({ ...approval, image: 'ghcr.io/house/tag:latest' }).expect(400);
      await approve({ ...approval, other: true }).expect(400);
      await approve({ ...approval, image: fixed }).expect(409);
      await approve({ ...approval, github: { ...blocked.github, fingerprint: '0'.repeat(64) } }).expect(409);
      await approve({ ...approval, github: { ...blocked.github, digest: '0'.repeat(64) } }).expect(409);
      revokeDuringApproval = () => role('revoke');
      await approve(approval).expect(403);
      revokeDuringApproval = undefined;
      role('grant');
      await list().expect(200, { images: [], staticImages: [fixed] });
      await approve(approval).expect(200, { ready: true });
      await list().expect(200, { images: [image], staticImages: [fixed] });
      expect((await preview().expect(200)).body.backendAvailable).toBe(true);
      await revoke(fixed).expect(409);
      await revoke(image).expect(200, { ready: true });
      expect((await preview().expect(200)).body.backendAvailable).toBe(false);
      role('revoke');
      await list().expect(403);
    } finally {
      server.close();
      vi.stubEnv('OMAT_RUNNER_URL', runnerUrl);
      vi.stubEnv('OMAT_RUNNER_ADMIN_TOKEN', '');
    }

    ready = true;
    const review = (await preview().expect(200)).body;
    expect(review.backendAvailable).toBe(true);
    await install({ ...review.github, digest: 'c'.repeat(64) }).expect(409);
    await install(review.github).expect(200);
    const [frame] = (await device.get(endpoint).set(paired).expect(200)).body.installations;
    expect(frame.package).toEqual(review.package);
    const target = { installationId: frame.installationId, digest: frame.digest };
    const invoke = () => device.post(endpoint + '/' + frame.appId + '/invoke').set(paired);
    const add = { ...target, payload: { action: 'increment' } };
    await invoke().send({ ...add, image }).expect(400);
    await invoke().send({ ...add, digest: 'd'.repeat(64) }).expect(403);
    await invoke().send(add).expect(200, { result: { count: 1 } });
    const read = (digest: string) => api.post(path + '/invoke').set(auth)
      .send({ ...target, digest, payload: { action: 'read' } });
    await read(target.digest).expect(200, { result: { count: 1 } });
    revokeDuringRun = true;
    await invoke().send(add).expect(409);
    await read(target.digest).expect(200, { result: { count: 1 } });
    await api.patch(path).set(auth).send({ deviceIds }).expect(200);
    const pkg: AppPackage = review.package;
    pkg.manifest.version = '1.1.0';
    pkg.manifest.permissions.device = [];
    writeFileSync(join(folder, 'draft.omat'), JSON.stringify(pkg));
    cli(tool, 'keygen', 'other.key');
    release = publish('changed-publisher', 'other.key');
    await preview().expect(409);
    release = publish('upgrade');
    const update = (await preview().expect(200)).body;
    await install(update.github).expect(200);
    await invoke().send(add).expect(403);
    await invoke().send({ ...add, digest: update.github.digest }).expect(403);
    await read(update.github.digest).expect(200, { result: { count: 1 } });
    await api.patch(path).set(auth).send({ enabled: false }).expect(200);
    await read(update.github.digest).expect(403);
    await api.delete(path).set(auth).expect(200);
    await read(update.github.digest).expect(403);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await runner?.close();
    rmSync(folder, { recursive: true, force: true });
  }
}
