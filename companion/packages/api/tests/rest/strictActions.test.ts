import request from 'supertest';
import { beforeAll, describe, it, vi } from 'vitest';
import type { Express } from 'express';

vi.mock('@sentry/node', () => ({ init: vi.fn() }));
vi.mock('@sentry/profiling-node', () => ({ nodeProfilingIntegration: vi.fn() }));

describe('strict action endpoints', () => {
  let app: Express;
  const id = 'a'.repeat(24);
  const event = '4529a8b7-afd3-4f4d-9e90-d31834d50642';
  beforeAll(async () => { app = (await import('../../src/app.js')).default; });
  const actions: ['post' | 'put', string, object][] = [
    ['put', '/v1/apps/' + id + '/family-paper', { action: 'withdraw', revision: 1 }],
    ['post', '/v1/apps/' + id + '/stories', { action: 'delete', id }],
    ['post', '/v1/apps/' + id + '/video-greetings', { action: 'remove', id }],
    ['post', '/v1/apps/' + id + '/programme', { action: 'cancel', id: event }],
    ['post', '/v1/devices/callback', { action: 'request', patientId: id }],
    ['post', '/v1/devices/mailbox/media/' + id + '/reply', { heart: true }],
  ];
  it.each(actions)('validates %s %s and retains authentication', async (method, url, data) => {
    await request(app)[method](url).send(data).expect(401);
    await request(app)[method](url).send({ ...data, organization: id }).expect(400);
    await request(app)[method](url + '?organization=' + id).send(data).expect(400);
  });
});
