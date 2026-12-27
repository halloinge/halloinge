import request from 'supertest';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

const auth = vi.fn();
vi.mock('../../src/devices/devicePairing.service.js', () => ({ getDeviceByApiKey: auth }));
vi.mock('@sentry/node', () => ({ init: vi.fn() }));
vi.mock('@sentry/profiling-node', () => ({ nodeProfilingIntegration: vi.fn() }));

describe('memory stories on a paired device', () => {
  let app: Express;
  const device = { patient: '1'.repeat(24), organization: '2'.repeat(24) };
  const id = 'a'.repeat(24);
  const get = () => request(app).get('/v1/devices/stories/' + id);
  const key = 'avmk_' + 'e'.repeat(64);

  beforeAll(async () => { app = (await import('../../src/app.js')).default; });
  afterEach(() => vi.restoreAllMocks());

  it('rejects missing credentials and missing assignments', async () => {
    await get().expect(401);
    auth.mockResolvedValue({ device: { ...device, patient: null } });
    await get().set('X-Device-Key', key).expect(403);
  });

  it('checks visibility on a direct media read, ignores query overrides and omits the viewer list', async () => {
    const { MemoryStory } = await import('../../src/apps/memoryStories.js');
    auth.mockResolvedValue({ device });
    const read = vi.spyOn(MemoryStory.collection, 'findOne').mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ _id: id, title: 'Am See', viewers: [id], photo: 'jpeg', voice: 'audio' });
    await get().query({ onDevice: 'false', organization: id }).set('X-Device-Key', key).expect(404);
    expect(JSON.parse(JSON.stringify(read.mock.calls[0][0]))).toEqual({ _id: id, ...device, onDevice: true });
    const result = await get().set('X-Device-Key', key).expect(200);
    expect(result.body).toEqual({ title: 'Am See', photo: 'jpeg', voice: 'audio' });
    expect(result.headers['cache-control']).toContain('no-store');
    expect(read.mock.calls[1][1]?.projection).toMatchObject({ photo: 1, voice: 1, map: 1 });
  });
});
