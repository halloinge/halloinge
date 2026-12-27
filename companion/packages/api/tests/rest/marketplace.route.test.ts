import request from 'supertest';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import app from '../../src/app.js';
import { configure, execute, install, uninstall } from '../../src/marketplace/installations.js';
import { catalog } from '../../src/marketplace/packages.js';

const actor = {
  id: 'alice', patient: '1'.repeat(24), organization: '2'.repeat(24),
  surface: 'companion', canManage: true,
} as const;
const path = '/v1/marketplace/patients/' + actor.patient;
const pkg = catalog.find(entry => entry.manifest.id === 'community.einkaufsliste')!;
const appId = pkg.manifest.id;
const entry = path + '/' + appId;
const invalid = { statusCode: 400 };
const forbidden = { statusCode: 403 };

describe('marketplace boundaries', () => {
  it('requires an authenticated session or paired device, including for the catalog', async () => {
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const api = request(server);
      await api.get(path).expect(401);
      await api.put(entry).expect(401);
      await api.post(path + '/github/preview').expect(401);
      await api.post(entry + '/invoke').expect(401);
      await api.post('/v1/marketplace/device/' + appId + '/invoke').expect(401);
      await api.patch(entry).expect(401);
      await api.delete(entry).expect(401);
      await api.post(entry + '/actions').expect(401);
      await api.get('/v1/marketplace/device').expect(401);
      await api.post('/v1/marketplace/device/' + appId + '/actions').expect(401);
    } finally {
      server.close();
    }
  });

  it('refuses management by a non-manager even for the correct patient', async () => {
    const user = { ...actor, canManage: false };
    await expect(install(user, appId, { package: pkg, deviceIds: [] }, async () => user)).rejects.toMatchObject(forbidden);
    await expect(configure(user, appId, { enabled: false }, async () => user)).rejects.toMatchObject(forbidden);
    await expect(uninstall(user, appId)).rejects.toMatchObject(forbidden);
  });

  it('refuses forged catalog identities, unknown official releases and script payloads', async () => {
    const upload = (id: string, values: object) => install(actor, id, { deviceIds: [], package: values }, async () => actor);
    await expect(upload(appId, { ...pkg, manifest: { ...pkg.manifest, name: 'Fälschung' } })).rejects.toMatchObject(invalid);
    const id = 'official.fake';
    await expect(upload(id, { ...pkg, manifest: { ...pkg.manifest, id } })).rejects.toMatchObject(invalid);
    await expect(upload(appId, { ...pkg, script: 'extra' })).rejects.toMatchObject(invalid);
    await expect(upload('private.other', pkg)).rejects.toMatchObject(invalid);
  });

  it('only accepts explicit grants and narrowly typed mutations', async () => {
    for (const body of [{}, { deviceIds: ['*'] }, { enabled: 'true' }, { enabled: true, source: 'catalog' }]) {
      await expect(configure(actor, appId, body, async () => actor)).rejects.toMatchObject(invalid);
    }
    const add = { action: 'items.add', title: 'Milch', operationId: 'click-01' };
    for (const values of [{ title: ' ' }, { title: 'x'.repeat(161) }, { patient: 'other' }, { action: 'exec' }]) {
      await expect(execute(actor, appId, { ...add, ...values })).rejects.toMatchObject(invalid);
    }
    await expect(execute({ ...actor, surface: 'device' }, appId, add)).rejects.toMatchObject(invalid);
  });
});
