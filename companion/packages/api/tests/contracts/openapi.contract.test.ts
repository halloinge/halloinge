import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

vi.mock('@sentry/node', () => ({
  init: vi.fn(),
}));

vi.mock('@sentry/profiling-node', () => ({
  nodeProfilingIntegration: vi.fn(() => ({})),
}));

const dirname = path.dirname(fileURLToPath(import.meta.url));
const baselinePath = path.resolve(dirname, 'openapi.contract.baseline.json');
const updateBaseline = process.env.UPDATE_OPENAPI_BASELINE === '1';
const httpMethods = new Set(['get', 'post', 'put', 'patch', 'delete', 'options', 'head']);
const nonContractKeys = new Set([
  'description',
  'example',
  'examples',
  'externalDocs',
  'operationId',
  'summary',
  'tags',
  'title',
]);

const sortJson = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    const sortedItems = value.map(sortJson);

    if (sortedItems.every((item) => ['boolean', 'number', 'string'].includes(typeof item))) {
      return [...sortedItems].sort();
    }

    return sortedItems;
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !nonContractKeys.has(key))
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, sortJson(item)]),
  );
};

const normalizeOpenApiContract = (document: Record<string, any>) => {
  const paths = Object.fromEntries(
    Object.entries(document.paths ?? {})
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([routePath, pathItem]) => [
        routePath,
        Object.fromEntries(
          Object.entries(pathItem as Record<string, unknown>)
            .filter(([method]) => httpMethods.has(method))
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([method, operation]) => [method, sortJson(operation)]),
        ),
      ]),
  );

  return sortJson({
    openapi: document.openapi,
    components: {
      schemas: document.components?.schemas,
      securitySchemes: document.components?.securitySchemes,
    },
    paths,
  });
};

describe('OpenAPI contract', () => {
  let app: Express;

  beforeAll(async () => {
    app = (await import('../../src/app.js')).default;
  });

  it('matches the reconnect contract and requires device-scoped caretaker access', async () => {
    const response = await request(app).get('/openapi.json').expect(200);
    const contract = normalizeOpenApiContract(response.body) as any;
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    const route = '/devices/{deviceId}/reconnect';
    expect(contract.paths[route]).toEqual(baseline.paths[route]);
    expect(contract.paths[route].post['x-middlewares']).toEqual(expect.arrayContaining([
      '`authMiddleware`', '`validateDevice`', '`validateOrganizationDelete`',
    ]));
    expect(contract.paths[route].post.requestBody.content['application/json'].schema.required)
      .toEqual(['pairingId', 'pairingSecret']);
  });

  it('matches the committed API contract baseline', async () => {
    const response = await request(app).get('/openapi.json').expect(200);
    const contract = normalizeOpenApiContract(response.body);
    const serializedContract = `${JSON.stringify(contract, null, 2)}\n`;

    if (updateBaseline) {
      fs.writeFileSync(baselinePath, serializedContract);
      return;
    }

    if (!fs.existsSync(baselinePath)) {
      throw new Error(
        `Missing OpenAPI contract baseline at ${baselinePath}. Run UPDATE_OPENAPI_BASELINE=1 npm run test:contract to create it.`,
      );
    }

    expect(serializedContract).toBe(fs.readFileSync(baselinePath, 'utf8'));
  });
});
