import { expect } from 'vitest';
import mongoose from 'mongoose';
import { database } from '../../src/auth/directory.js';

export async function checkOpenHealth(base: string, token: string) {
  const db = database();
  const organization = new mongoose.Types.ObjectId();
  const patient = new mongoose.Types.ObjectId();
  const event = new mongoose.Types.ObjectId();
  const path = base + 'fhir/R4/Patient/' + patient + '/openhealth';
  const observation = path + '/Observation/' + event;
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  const permission = (method: string, confirm = true) =>
    fetch(path + '/permission', {
      headers,
      method,
      body: JSON.stringify({ confirm }),
    });
  const read = () => fetch(observation, { headers });
  const root = 'https://example.invalid/companion/';
  delete process.env.OPENHEALTH_FHIR_BASE_URL;
  expect((await read()).status).toBe(404);
  process.env.OPENHEALTH_FHIR_BASE_URL = root;
  await db.collection('users').insertOne({
    _id: patient,
    organization,
    role: 'patient',
    meta: { firstName: 'Mara', lastName: 'Beispiel', birthdate: '1980-08-14', address: 'Private' },
  });
  expect((await permission('POST')).status).toBe(403);
  const member = await db.collection('users').insertOne({ organization, owner: 'auth0|existing', role: 'user' });
  expect((await permission('POST', false)).status).toBe(400);
  expect((await read()).status).toBe(403);
  expect((await permission('POST')).status).toBe(200);
  const events = db.collection('detectionEvents');
  await events.insertOne({
    _id: event,
    patient,
    organization,
    status: 'failed',
    type: 'fall',
    startedAt: new Date('2025-01-02T15:00:00Z'),
    evidence: ['Private'],
    summary: 'Private',
    aiResult: { raw: 'Private' },
  });
  expect((await read()).status).toBe(422);
  await events.updateOne({ _id: event }, { $set: { status: 'probable', patient: new mongoose.Types.ObjectId() } });
  expect((await read()).status).toBe(404);
  await events.updateOne({ _id: event }, { $set: { patient } });
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  const bundle = await response.json();
  expect(bundle).toEqual({
    resourceType: 'Bundle',
    type: 'collection',
    entry: [
      {
        fullUrl: root + 'Patient/' + patient,
        resource: {
          resourceType: 'Patient',
          id: String(patient),
          name: [{ family: 'Beispiel', given: ['Mara'] }],
          birthDate: '1980-08-14',
        },
      },
      {
        fullUrl: root + 'Observation/' + event,
        resource: {
          resourceType: 'Observation',
          id: String(event),
          status: 'final',
          subject: { reference: root + 'Patient/' + patient },
          effectiveDateTime: '2025-01-02',
          code: { text: 'Automated fall detection' },
          valueString: 'Probably detected',
        },
      },
    ],
  });
  expect(await db.collection('fhirAuditEvents').countDocuments({ patient, resourceType: 'Bundle' })).toBe(1);
  expect((await permission('DELETE')).status).toBe(204);
  expect((await read()).status).toBe(403);
  await permission('POST');
  await db.collection('openHealthPreviews').updateMany({}, { $set: { expiresAt: new Date(0) } });
  expect((await read()).status).toBe(403);
  await permission('POST');
  await db.collection('users').deleteOne({ _id: member.insertedId });
  expect((await read()).status).toBe(403);
  delete process.env.OPENHEALTH_FHIR_BASE_URL;
}
