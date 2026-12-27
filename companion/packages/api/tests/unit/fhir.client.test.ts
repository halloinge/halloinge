import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FhirClientError, FhirR4Client } from '../../src/fhir/fhir.client.js';

describe('FHIR R4 client', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads FHIR JSON with a backend-only bearer token', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ resourceType: 'Patient', id: 'patient-1' }), {
        status: 200,
        headers: { 'content-type': 'application/fhir+json' },
      }),
    );
    const client = new FhirR4Client({
      baseUrl: 'http://localhost:8080/fhir/R4',
      authentication: { type: 'bearer', token: 'server-secret' },
    });

    await expect(client.read('Patient', 'patient-1')).resolves.toMatchObject({
      resourceType: 'Patient',
      id: 'patient-1',
    });
    const [target, init] = vi.mocked(fetch).mock.calls[0];
    expect(String(target)).toBe('http://localhost:8080/fhir/R4/Patient/patient-1');
    expect(init?.headers).toMatchObject({ authorization: 'Bearer server-secret' });
  });

  it('keeps searches inside the configured FHIR base path', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ resourceType: 'Bundle', type: 'searchset', total: 0 }), { status: 200 }),
    );
    const client = new FhirR4Client({
      baseUrl: 'http://localhost:8080/fhir/R4/',
      authentication: { type: 'none' },
    });
    const parameters = new URLSearchParams({ patient: '123', status: 'active' });

    await client.search('MedicationStatement', parameters);

    expect(String(vi.mocked(fetch).mock.calls[0][0])).toBe(
      'http://localhost:8080/fhir/R4/MedicationStatement?patient=123&status=active',
    );
  });

  it('returns an OperationOutcome with upstream errors', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          resourceType: 'OperationOutcome',
          issue: [{ severity: 'error', code: 'not-found' }],
        }),
        { status: 404 },
      ),
    );
    const client = new FhirR4Client({
      baseUrl: 'http://localhost:8080/fhir/R4/',
      authentication: { type: 'none' },
    });

    const error = await client.read('Patient', 'missing').catch((candidate) => candidate);

    expect(error).toBeInstanceOf(FhirClientError);
    expect(error).toMatchObject({ status: 404, operationOutcome: { resourceType: 'OperationOutcome' } });
  });

  it('submits transaction bundles as FHIR JSON', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ resourceType: 'Bundle', type: 'transaction-response' }), { status: 200 }),
    );
    const client = new FhirR4Client({
      baseUrl: 'http://localhost:8080/fhir/R4/',
      authentication: { type: 'none' },
    });
    const bundle = {
      resourceType: 'Bundle' as const,
      type: 'transaction' as const,
      entry: [
        {
          resource: { resourceType: 'Observation', id: 'event-1' },
          request: { method: 'PUT' as const, url: 'Observation/event-1' },
        },
      ],
    };

    await client.transaction(bundle);

    const [, init] = vi.mocked(fetch).mock.calls[0];
    expect(init).toMatchObject({
      method: 'POST',
      headers: expect.objectContaining({ 'content-type': 'application/fhir+json' }),
    });
    expect(JSON.parse(String(init?.body))).toEqual(bundle);
  });

  it('rejects path traversal before making a request', async () => {
    const client = new FhirR4Client({
      baseUrl: 'http://localhost:8080/fhir/R4/',
      authentication: { type: 'none' },
    });

    await expect(client.request('../Patient/1')).rejects.toThrow('escaped the configured base URL');
    expect(fetch).not.toHaveBeenCalled();
  });
});
