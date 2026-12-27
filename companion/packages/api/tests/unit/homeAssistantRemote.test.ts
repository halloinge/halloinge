import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDecipheriv } from 'node:crypto';
const mocks = vi.hoisted(() => ({
  getById: vi.fn(),
  credential: vi.fn(),
  findOne: vi.fn(),
  updateOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
}));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class extends Error {
    constructor(public statusCode: number, message: string) {
      super(message);
    }
  },
  devicesService: { getById: mocks.getById },
  catchAsync: (handler: any) => (req: any, res: any, next: any) => Promise.resolve(handler(req, res)).catch(next),
  auth: (role: string) => (req: any, res: any, next: any) => {
    if (!req.headers.authorization) return res.sendStatus(401);
    if (role === 'manageUsers' && req.headers.authorization !== 'Bearer manager') return res.sendStatus(403);
    next();
  },
  validateDevice: (req: any, res: any, next: any) => (req.headers['x-test-deny'] ? res.sendStatus(403) : next()),
}));
vi.mock('../../src/devices/deviceCredential.model.js', () => ({ default: { findOne: mocks.credential } }));
vi.mock('../../src/homeAssistant/remote.model.js', () => ({
  default: {
    findOne: mocks.findOne,
    updateOne: mocks.updateOne,
    findOneAndUpdate: mocks.findOneAndUpdate,
  },
}));
import route from '../../src/homeAssistant/remote.route.js';
import { activeRemote, digest, remoteConfig } from '../../src/homeAssistant/remote.service.js';
const id = 'a'.repeat(24);
const token = 'b'.repeat(64);
const app = express();
app.use(express.json());
app.use('/home-assistant', route);
app.use((error: any, _req: any, res: any, _next: any) =>
  res.status(error.statusCode || 500).json({ message: error.message })
);
beforeEach(() => {
  vi.clearAllMocks();
  process.env.HA_REMOTE_DOMAIN = 'ha.example.org';
  process.env.HA_REMOTE_GRANT_KEY = 'c'.repeat(64);
  mocks.getById.mockResolvedValue({ kind: 'avatarmediki', patient: 'patient-1', organization: 'org-1' });
  mocks.credential.mockResolvedValue({ keyHash: 'paired-hash' });
  mocks.findOne.mockResolvedValue({ _id: 'remote', tokenHash: digest(token), lastSeenAt: new Date() });
});
describe('Home Assistant remote authorization', () => {
  it('accepts valid subdomains and rejects malformed or oversized DNS labels', () => {
    try {
      vi.stubEnv('HA_REMOTE_DOMAIN', 'ha-demo.example.org');
      expect(remoteConfig().domain).toBe('ha-demo.example.org');
      for (const invalid of ['', 'ha..org', '-ha.org', 'ha-.org', 'ha.1', 'a'.repeat(64) + '.org', 'a.'.repeat(126) + 'org']) {
        vi.stubEnv('HA_REMOTE_DOMAIN', invalid);
        expect(remoteConfig).toThrow(/Home-Assistant/);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it('requires caretaker authentication and existing device membership', async () => {
    expect((await request(app).post(`/home-assistant/${id}/launch`)).status).toBe(401);
    expect(
      (await request(app).post(`/home-assistant/${id}/launch`).set('Authorization', 'Bearer reader').set('x-test-deny', '1'))
        .status
    ).toBe(403);
    expect((await request(app).post(`/home-assistant/${id}/provision`).set('Authorization', 'Bearer reader')).status).toBe(
      403
    );
    expect((await request(app).delete(`/home-assistant/${id}`).set('Authorization', 'Bearer reader')).status).toBe(403);
  });
  it('binds access to patient, organization and current paired credential', async () => {
    await activeRemote(id);
    expect(mocks.findOne).toHaveBeenCalledWith({
      device: id,
      enabled: true,
      patient: 'patient-1',
      organization: 'org-1',
      credentialHash: 'paired-hash',
    });
    mocks.credential.mockResolvedValue(null);
    expect((await request(app).get(`/home-assistant/${id}/authorize`).set('Authorization', 'Bearer reader')).status).toBe(
      409
    );
    mocks.credential.mockResolvedValue({ keyHash: 'rotated' });
    mocks.findOne.mockResolvedValue(null);
    expect((await request(app).get(`/home-assistant/${id}/authorize`).set('Authorization', 'Bearer reader')).status).toBe(
      403
    );
  });
  it('stores only the tunnel key hash and never includes the key in status', async () => {
    const result = await request(app).post(`/home-assistant/${id}/provision`).set('Authorization', 'Bearer manager');
    expect(result.status).toBe(200);
    expect(result.body.tunnelKey).toMatch(/^[a-f0-9]{64}$/);
    expect(mocks.findOneAndUpdate.mock.calls[0][1].$set.tokenHash).toBe(digest(result.body.tunnelKey));
    const status = await request(app).get(`/home-assistant/${id}/status`).set('Authorization', 'Bearer reader');
    expect(status.body).toEqual({ configured: true, enabled: true, tunnelConnected: true });
  });
  it('validates installation tunnel keys and fails closed when disabled', async () => {
    expect((await request(app).post('/home-assistant/tunnel/authorize').send({ deviceId: id })).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/home-assistant/tunnel/authorize')
          .set('x-ha-tunnel-key', 'f'.repeat(64))
          .send({ deviceId: id })
      ).status
    ).toBe(401);
    const valid = await request(app)
      .post('/home-assistant/tunnel/authorize')
      .set('x-ha-tunnel-key', token)
      .send({ deviceId: id });
    expect(valid.body.domain).toBe(`${id}.ha.example.org`);
    mocks.findOne.mockResolvedValue(null);
    expect(
      (await request(app).post('/home-assistant/tunnel/authorize').set('x-ha-tunnel-key', token).send({ deviceId: id }))
        .status
    ).toBe(403);
  });
  it('launch tickets encrypt the caretaker token, are short-lived and use the installation host', async () => {
    const response = await request(app).post(`/home-assistant/${id}/launch`).set('Authorization', 'Bearer reader');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.url).toBe(`https://${id}.ha.example.org/_omat/launch`);
    const data = Buffer.from(response.body.ticket, 'base64url');
    expect(data.toString()).not.toContain('Bearer reader');
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from('c'.repeat(64), 'hex'), data.subarray(0, 12));
    decipher.setAAD(Buffer.from('omat-ha-grant-v1'));
    decipher.setAuthTag(data.subarray(-16));
    const grant = JSON.parse(Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString());
    expect(grant.authorization).toBe('Bearer reader');
    expect(grant.revision).toBe(digest(token));
    expect(grant.exp - Date.now()).toBeLessThanOrEqual(60000);
  });
  it('reports unconfigured deployments without enabling a launch', async () => {
    delete process.env.HA_REMOTE_GRANT_KEY;
    expect(
      (await request(app).get(`/home-assistant/${id}/status`).set('Authorization', 'Bearer reader')).body.configured
    ).toBe(false);
    expect((await request(app).post(`/home-assistant/${id}/launch`).set('Authorization', 'Bearer reader')).status).toBe(503);
  });
});
