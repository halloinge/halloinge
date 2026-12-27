import { describe, expect, it } from 'vitest';

import {
  capabilityStatement,
  detectionExportTransactionBundle,
  observationResource,
  patientResource,
  provenanceResource,
} from '../../src/fhir/fhir.resources.js';
import { AVATARMEDIKI_CODE_SYSTEM, AVATARMEDIKI_DETECTION_PROFILE } from '../../src/fhir/fhir.constants.js';

const ids = {
  event: '65a63cfdc48687aa35b8a97e',
  patient: '65a63cfdc48687aa35b8a97f',
  device: '65a63cfdc48687aa35b8a980',
  organization: '65a63cfdc48687aa35b8a981',
};

describe('FHIR R4 resource mapping', () => {
  it('maps a patient without exposing email or arbitrary metadata', () => {
    const resource = patientResource({
      _id: ids.patient,
      email: 'private@example.com',
      organization: ids.organization,
      meta: {
        firstName: 'Erika',
        lastName: 'Musterfrau',
        birthdate: '1942-03-04T00:00:00.000Z',
        gender: 'female',
        privateNote: 'must not leave the companion API',
        fhirIdentifiers: [
          { system: 'https://hospital.example/sid/patient', value: 'P-4711' },
          { system: 'not a uri', value: 'ignored' },
        ],
      },
    });

    expect(resource).toMatchObject({
      resourceType: 'Patient',
      id: ids.patient,
      name: [{ family: 'Musterfrau', given: ['Erika'] }],
      gender: 'female',
      birthDate: '1942-03-04',
      managingOrganization: { reference: `Organization/${ids.organization}` },
    });
    expect(resource.identifier).toEqual(
      expect.arrayContaining([{ system: 'https://hospital.example/sid/patient', value: 'P-4711' }]),
    );
    expect(JSON.stringify(resource)).not.toContain('private@example.com');
    expect(JSON.stringify(resource)).not.toContain('privateNote');
    expect(JSON.stringify(resource)).not.toContain('not a uri');
  });

  it('maps an AI intake result to an Observation, never a MedicationAdministration', () => {
    const resource = observationResource({
      _id: ids.event,
      runId: 'run-2026-08-29',
      type: 'medication_intake',
      trigger: 'background',
      status: 'confirmed',
      patient: ids.patient,
      device: ids.device,
      organization: ids.organization,
      startedAt: '2026-08-29T08:00:00.000Z',
      endedAt: '2026-08-29T08:00:12.000Z',
      localConfidence: 0.75,
      aiConfidence: 0.8734,
      summary: 'Einnahme wahrscheinlich erkannt',
      aiUsage: { model: 'clinical-model', raw: 'not exported' },
    });

    expect(resource).toMatchObject({
      resourceType: 'Observation',
      id: ids.event,
      meta: { profile: [AVATARMEDIKI_DETECTION_PROFILE] },
      status: 'final',
      subject: { reference: `Patient/${ids.patient}` },
      device: { reference: `Device/${ids.device}` },
      code: {
        coding: [
          {
            system: AVATARMEDIKI_CODE_SYSTEM,
            code: 'medication-intake-detection',
          },
        ],
      },
      valueCodeableConcept: {
        coding: [{ code: 'confirmed' }],
      },
    });
    expect(resource.component).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: expect.objectContaining({ coding: [expect.objectContaining({ code: 'ai-confidence' })] }),
          valueQuantity: expect.objectContaining({ value: 87.34, code: '%' }),
        }),
      ]),
    );
    expect(JSON.stringify(resource)).not.toContain('not exported');
    expect(JSON.stringify(resource)).not.toContain('trigger');
  });

  it('marks a failed assessment as entered in error', () => {
    const resource = observationResource({
      _id: ids.event,
      runId: 'failed-run',
      type: 'fall',
      status: 'failed',
      patient: ids.patient,
      device: ids.device,
      startedAt: '2026-08-29T08:00:00.000Z',
      endedAt: '2026-08-29T08:00:02.000Z',
    });

    expect(resource.status).toBe('entered-in-error');
    expect((resource.valueCodeableConcept as any).coding[0].code).toBe('failed');
  });

  it('records device and model provenance without raw model output', () => {
    const resource = provenanceResource({
      _id: ids.event,
      runId: 'run-1',
      type: 'fall',
      status: 'probable',
      patient: ids.patient,
      device: ids.device,
      organization: ids.organization,
      startedAt: '2026-08-29T08:00:00.000Z',
      endedAt: '2026-08-29T08:00:02.000Z',
      aiUsage: { model: 'gpt-clinical', rawResult: 'private' },
    });

    expect(resource).toMatchObject({
      resourceType: 'Provenance',
      id: `${ids.event}-provenance`,
      target: [{ reference: `Observation/${ids.event}` }],
      agent: [
        {
          who: { reference: `Device/${ids.device}` },
          onBehalfOf: { reference: `Organization/${ids.organization}` },
        },
      ],
    });
    expect(JSON.stringify(resource)).toContain('gpt-clinical');
    expect(JSON.stringify(resource)).not.toContain('private');
  });

  it('builds an idempotent transaction for an upstream FHIR server', () => {
    const bundle = detectionExportTransactionBundle(
      {
        _id: ids.event,
        runId: 'run-1',
        type: 'fall',
        status: 'confirmed',
        patient: ids.patient,
        device: ids.device,
        organization: ids.organization,
        startedAt: '2026-08-29T08:00:00.000Z',
        endedAt: '2026-08-29T08:00:02.000Z',
      },
      {
        patient: 'Patient/kis-patient-1',
        device: 'Device/kis-device-1',
        organization: 'Organization/kis-org-1',
      },
    );

    expect(bundle).toMatchObject({
      resourceType: 'Bundle',
      type: 'transaction',
      entry: [
        {
          resource: {
            resourceType: 'Observation',
            subject: { reference: 'Patient/kis-patient-1' },
            device: { reference: 'Device/kis-device-1' },
          },
          request: { method: 'PUT', url: `Observation/${ids.event}` },
        },
        {
          resource: {
            resourceType: 'Provenance',
            target: [{ reference: `Observation/${ids.event}` }],
          },
          request: { method: 'PUT', url: `Provenance/${ids.event}-provenance` },
        },
      ],
    });
  });

  it('advertises only the implemented read and search capabilities', () => {
    const capability = capabilityStatement();
    const rest = (capability.rest as any[])[0];
    const observation = rest.resource.find((entry: any) => entry.type === 'Observation');

    expect(capability.fhirVersion).toBe('4.0.1');
    expect(capability.format).toEqual(['application/fhir+json']);
    expect(observation.interaction).toEqual([{ code: 'read' }, { code: 'search-type' }]);
    expect(JSON.stringify(capability)).not.toContain('create');
    expect(JSON.stringify(capability)).not.toContain('update');
  });
});
