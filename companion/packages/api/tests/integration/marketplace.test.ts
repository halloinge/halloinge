import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { config } from '@internetderdinge/api';
import mongoose from 'mongoose';
import request from 'supertest';
import { expect, it, vi } from 'vitest';
import app from '../../src/app.js';
import { database, prepareDirectory } from '../../src/auth/directory.js';
import { createDeviceApiKey, hashSecret } from '../../src/devices/devicePairing.crypto.js';
import DeviceCredential from '../../src/devices/deviceCredential.model.js';
import { communityFlow } from './communityFlow.js';
import { catalog } from '../../src/marketplace/packages.js';

// Real Better Auth, device pairing credentials and MongoDB. Only use a fresh local test database.
const bridge = process.env.RUN_LOCAL_MARKETPLACE_TESTS === 'bridge';
it.runIf(bridge || process.env.RUN_LOCAL_MARKETPLACE_TESTS === '1')(
  'scopes marketplace installs, upgrades, concurrent actions, revocation and reassignment',
  async () => {
    expect(config.env).toBe('test');
    expect(config.mongoose.url).toMatch(/^mongodb:\/\/127\.0\.0\.1:\d+\/inge-marketplace-[a-f0-9]{16}-test$/);
    await mongoose.connect(config.mongoose.url, { serverSelectionTimeoutMS: 3000 });
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing local server');
      const api = request(server);
      const origin = 'http://127.0.0.1:' + address.port;
      process.env.BETTER_AUTH_URL = origin;
      process.env.BETTER_AUTH_SETUP_TOKEN = randomUUID();
      // Existing installations opt in explicitly, even with working runner credentials.
      delete process.env.OMAT_RUNNER_BOOTSTRAP_ADMIN;
      process.env.OMAT_RUNNER_URL = 'http://127.0.0.1:8787';
      process.env.OMAT_RUNNER_TOKEN = randomUUID();
      process.env.OMAT_RUNNER_ADMIN_TOKEN = randomUUID();
      const db = database();
      expect(await db.collection('authUsers').countDocuments()).toBe(0);
      await prepareDirectory();
      const account = await api.post('/v1/auth/sign-up/email')
        .set('origin', origin).set('x-registration-code', process.env.BETTER_AUTH_SETUP_TOKEN)
        .send({ name: 'Test', email: 'admin@example.invalid', password: randomUUID() }).expect(200);
      const session = await api.post('/v1/session').set('x-companion', 'web')
        .set('cookie', account.headers['set-cookie'][0].split(';')[0]).send({}).expect(200);
      const auth = { authorization: 'Bearer ' + session.body.token };
      const owner = session.body.user.sub;
      expect(session.body.user['https://halloinge.com/roles']).toEqual([]);
      process.env.OMAT_RUNNER_BOOTSTRAP_ADMIN = 'true';
      const newId = () => new mongoose.Types.ObjectId();
      const organization = newId(), patient = newId(), other = newId(), foreign = newId();
      const users = db.collection('users');
      await users.insertMany([
        { _id: patient, organization, category: 'patient', role: 'patient' },
        { _id: other, organization, category: 'patient', role: 'patient' },
        { _id: foreign, organization: newId(), category: 'patient', role: 'patient' },
        { owner, organization, category: 'relative', role: 'admin', status: 'accept' },
      ]);
      const devices = db.collection('devices');
      const device = newId();
      const key = createDeviceApiKey();
      await devices.insertOne({ _id: device, patient, organization, kind: 'avatarmediki' });
      await DeviceCredential.create({ device, keyHash: hashSecret(key) });
      const paired = { 'x-device-key': key };
      const root = '/v1/marketplace';
      const base = root + '/patients/' + patient;
      const pkg = catalog.find(entry => entry.manifest.id === 'community.einkaufsliste')!;
      const suffix = '/' + pkg.manifest.id;
      const entry = base + suffix;
      const deviceActions = root + '/device' + suffix + '/actions';
      const readDevice = async () => (await api.get(root + '/device').set(paired).expect(200)).body.installations;
      const deviceIds = [String(device)];
      const body = { package: pkg, deviceIds };

      await api.get(root + '/patients/' + foreign).set(auth).expect(403);
      const admin = await api.get(base).set(auth).expect('Cache-Control', /no-store/).expect(200);
      expect(admin.body).toEqual({ canManage: true, canManageImages: false, installations: [], catalog });
      if (bridge) {
        // Optional full-stack run against the compiled device Express app.
        vi.stubEnv('MEMO_API_URL', origin + '/v1');
        vi.stubEnv('AUTH_MODE', 'memo-api-key');
        const { createApplication } = createRequire(import.meta.url)('../../../../../deviceapp/server-dist/server/app.js');
        const host = await createApplication();
        const local = host.app.listen(0, '127.0.0.1');
        try {
          await once(local, 'listening');
          const deviceApi = request(local);
          const endpoint = '/api/device-pairing/marketplace';
          const file = new URL('../../../../../apps/examples/private.wochenmarkt-1.0.0.omat', import.meta.url);
          const example = JSON.parse(readFileSync(file, 'utf8'));
          const path = base + '/' + example.manifest.id;
          await api.put(path).set(auth).send({ package: example, deviceIds }).expect(200);
          const snapshot = () => deviceApi.get(endpoint).set(paired).expect(200);
          const [installed] = (await snapshot()).body.installations;
          expect(installed.package).toEqual(example);
          const { installationId } = installed;
          const action = { installationId, action: 'items.add', operationId: randomUUID(), title: 'Eier' };
          const send = () => deviceApi.post(endpoint + '/' + example.manifest.id + '/actions').set(paired).send(action);
          await send().expect(200);
          const [list] = (await api.get(base).set(auth).expect(200)).body.installations;
          expect(list.items).toMatchObject([{ title: 'Eier', done: false }]);
          await api.post(path + '/actions').set(auth).send({
            action: 'items.setDone', installationId, id: list.items[0].id, expectedRevision: 1, done: true,
          }).expect(200);
          expect((await snapshot()).body.installations[0].items[0]).toMatchObject({ done: true, revision: 2 });
          await api.patch(path).set(auth).send({ deviceIds: [] }).expect(200);
          expect((await snapshot()).body.installations).toEqual([]);
          await send().expect(403);
          await api.delete(path).set(auth).expect(200);
          await communityFlow(api, deviceApi, base, auth, paired, deviceIds);
        } finally {
          local.close();
          await host.close();
          vi.unstubAllEnvs();
        }
      }
      const apiKey = createDeviceApiKey().slice(5);
      await db.collection('tokens').insertOne({ owner, value: hashSecret(apiKey) });
      await api.put(entry).set('x-api-key', apiKey).send(body).expect(403);
      await api.put(entry).set(auth).send({ ...body, deviceIds: [String(newId())] }).expect(403);
      await api.put(entry).set(auth).send({ ...body, deviceIds: [] }).expect(200, {});
      expect(await readDevice()).toEqual([]);
      await api.patch(entry).set(auth).send({ deviceIds }).expect(200);
      const [installed] = await readDevice();
      const { installationId } = installed;
      expect(installed).toEqual({ installationId, appId: pkg.manifest.id, package: pkg, items: [] });
      const add = { action: 'items.add', title: 'Milch', operationId: randomUUID(), installationId };
      const fromDevice = (data: object) => api.post(deviceActions).set(paired).send(data);
      await Promise.all([fromDevice(add).expect(200), fromDevice(add).expect(200)]);
      await fromDevice({ ...add, title: 'Brot' }).expect(409);
      const [list] = await readDevice();
      const item = list.items[0];
      expect(list.items).toEqual([{ id: expect.any(String), title: 'Milch', done: false, revision: 1 }]);
      const done = { action: 'items.setDone', id: item.id, expectedRevision: 1, done: true, installationId };
      await fromDevice(done).expect(403);
      await users.updateOne({ owner }, { $set: { role: 'user' } });
      expect((await api.get(base).set(auth).expect(200)).body.canManage).toBe(false);
      await api.delete(entry).set(auth).expect(403);
      await api.post(entry + '/actions').set(auth).send(done).expect(200);
      await api.post(entry + '/actions').set(auth).send(done).expect(409);
      await api.post(entry + '/actions').set(auth).send(add).expect(200);
      expect((await readDevice())[0].items).toHaveLength(2);
      const basket = { ...add, operationId: randomUUID(), title: 'Apfel', additionalTitles: ['Zimt', 'Zucker'] };
      await Promise.all([fromDevice(basket).expect(200), fromDevice(basket).expect(200)]);
      await fromDevice({ ...basket, additionalTitles: ['Zimt'] }).expect(409);
      await fromDevice({ ...basket, additionalTitles: Array(24).fill('Zu viele') }).expect(400);
      expect((await readDevice())[0].items.map((item: { title: string }) => item.title))
        .toEqual(['Milch', 'Milch', 'Apfel', 'Zimt', 'Zucker']);
      await users.updateOne({ owner }, { $set: { role: 'onlyself' } });
      await api.get(base).set(auth).expect(403);
      await users.updateOne({ owner }, { $set: { role: 'admin', status: 'revoked' } });
      await api.get(base).set(auth).expect(403);
      await users.updateOne({ owner }, { $set: { status: 'accepted' } });
      await api.patch(entry).set(auth).send({ enabled: false }).expect(200);
      expect(await readDevice()).toEqual([]);
      await fromDevice(add).expect(403);
      await api.patch(entry).set(auth).send({ enabled: true }).expect(200);
      expect((await readDevice())[0].items[0]).toMatchObject({ done: true, revision: 2 });
      await api.patch(entry).set(auth).send({ deviceIds: [] }).expect(200);
      await fromDevice(add).expect(403);
      await api.patch(entry).set(auth).send({ deviceIds }).expect(200);
      const cards = catalog.find(entry => entry.manifest.id === 'official.erzaehlkarten')!;
      const cardEntry = base + '/' + cards.manifest.id;
      await api.put(cardEntry).set(auth).send({ package: cards, deviceIds }).expect(200);
      const card = (await readDevice()).find((a: { appId: string }) => a.appId === cards.manifest.id);
      expect(card).toMatchObject({ package: cards, items: [] });
      await api.post(cardEntry + '/actions').set(auth).send({ ...add, installationId: card.installationId }).expect(403);
      await api.delete(cardEntry).set(auth).expect(200);
      await devices.updateOne({ _id: device }, { $set: { patient: other } });
      expect(await readDevice()).toEqual([]);
      await api.put(root + '/patients/' + other + suffix).set(auth).send(body).expect(200);
      await fromDevice(add).expect(403);
      expect((await readDevice())[0].items).toEqual([]);
      await DeviceCredential.updateOne({ device }, { $set: { revokedAt: new Date() } });
      await api.get(root + '/device').set(paired).expect(401);

      const local = structuredClone(pkg);
      local.manifest.id = 'private.test';
      const localEntry = base + '/' + local.manifest.id;
      const upload = () => api.put(localEntry).set(auth).send({ package: local, deviceIds: [] });
      await upload().expect(200);
      await api.post(localEntry + '/actions').set(auth)
        .send({ action: 'items.add', title: 'Brot', operationId: randomUUID() }).expect(200);
      local.manifest.version = '1.0.10';
      await upload().expect(200);
      local.manifest.version = '1.0.9';
      await upload().expect(409);
      const apps = (await api.get(base).set(auth).expect(200)).body.installations;
      expect(apps.find((a: { appId: string }) => a.appId === local.manifest.id)).toMatchObject({
        source: 'private', items: [{ title: 'Brot' }], package: { manifest: { version: '1.0.10' } },
      });
      await db.collection('marketplaceInstallations').updateOne(
        { appId: local.manifest.id }, { $set: { 'package.manifest.name': 'Verändert' } }
      );
      expect((await api.get(base).set(auth)).body.installations).toHaveLength(1);
      await api.post(localEntry + '/actions').set(auth)
        .send({ action: 'items.add', title: 'Brot', operationId: randomUUID() }).expect(403);
      await api.delete(localEntry).set(auth).expect(200);
      await api.delete(entry).set(auth).expect(200);
      expect((await api.get(base).set(auth).expect(200)).body.installations).toEqual([]);
    } finally {
      server.close();
      await mongoose.disconnect();
    }
  },
  30_000
);
