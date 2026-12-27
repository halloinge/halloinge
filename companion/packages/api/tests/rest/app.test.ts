import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

vi.mock('@sentry/node', () => ({
  init: vi.fn(),
}));

vi.mock('@sentry/profiling-node', () => ({
  nodeProfilingIntegration: vi.fn(() => ({})),
}));

describe('REST API app', () => {
  let app: Express;

  beforeAll(async () => {
    app = (await import('../../src/app.js')).default;
  });

  it('exposes a health check without authentication', async () => {
    const response = await request(app).get('/health').expect(200);

    expect(response.text).toContain('AvatarMediKi Companion API');
    expect(response.text).toContain('env: test');
  });

  it('exposes the OpenAPI document', async () => {
    const response = await request(app).get('/openapi.json').expect(200);

    expect(response.body).toMatchObject({
      openapi: '3.0.3',
      info: {
        title: 'AvatarMediKi Companion API',
        version: '1.0.0',
      },
    });
    expect(response.body.paths).toEqual(expect.any(Object));
    expect(Object.keys(response.body.paths).length).toBeGreaterThan(0);
  });

  it('exposes the public FHIR R4 capability statement', async () => {
    const response = await request(app)
      .get('/v1/fhir/R4/metadata')
      .expect('content-type', /application\/fhir\+json/)
      .expect(200);

    expect(response.body).toMatchObject({
      resourceType: 'CapabilityStatement',
      fhirVersion: '4.0.1',
      kind: 'instance',
    });
  });

  it('returns the shared API 404 shape for unknown routes', async () => {
    const response = await request(app).get('/v1/does-not-exist').expect(404);

    expect(response.body).toMatchObject({
      code: 404,
      message: 'Not found',
    });
  });
});

describe('call signaling upgrades', () => {
  it('rejects URL-only callers on both endpoints', async () => {
    const { default: WebSocket } = await import('ws');
    const { default: application } = await import('../../src/app.js');
    const server = application.listen(0, '127.0.0.1');
    try {
      await new Promise<void>(resolve => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No local listener');
      for (const path of ['calls', 'companion/ws/calls']) {
        const ws = new WebSocket(`ws://127.0.0.1:${address.port}/v1/${path}?userId=caller`);
        const result = await new Promise<number>((resolve, reject) => {
          ws.once('open', () => ws.send(JSON.stringify({ type: 'call', to: 'recipient' })));
          ws.once('message', () => reject(new Error('Unauthenticated signaling response')));
          ws.once('close', resolve);
          ws.once('error', reject);
        });
        expect(result).toBe(1008);
      }
    } finally { server.close(); }
  });
});
