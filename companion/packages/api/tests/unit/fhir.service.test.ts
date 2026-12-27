import { describe, expect, it } from 'vitest';

import { AVATARMEDIKI_CODE_SYSTEM, clinicalDetectionTypes } from '../../src/fhir/fhir.constants.js';
import {
  clinicalObservationQuery,
  observationIdFromReference,
  patientIdFromReference,
} from '../../src/fhir/fhir.service.js';

const patientId = '65a63cfdc48687aa35b8a97f';
const observationId = '65a63cfdc48687aa35b8a97e';

describe('FHIR R4 search normalization', () => {
  it('accepts only local Patient and Observation references', () => {
    expect(patientIdFromReference(`Patient/${patientId}`)).toBe(patientId);
    expect(patientIdFromReference(`https://external.example/fhir/Patient/${patientId}`)).toBe('');
    expect(observationIdFromReference(`Observation/${observationId}`)).toBe(observationId);
    expect(observationIdFromReference('../Observation/' + observationId)).toBe('');
  });

  it('maps the local code system and rejects a foreign code system', () => {
    expect(
      clinicalObservationQuery({
        patientId,
        code: `${AVATARMEDIKI_CODE_SYSTEM}|fall-detection`,
      }),
    ).toMatchObject({ filter: { patient: patientId, type: 'fall' } });

    expect(
      clinicalObservationQuery({
        patientId,
        code: 'https://hospital.example/CodeSystem/events|fall-detection',
      }),
    ).toBeNull();
  });

  it('preserves FHIR date prefixes and bounds the result count', () => {
    const query = clinicalObservationQuery({
      patientId,
      date: 'gt2026-08-29T08:00:00.000Z',
      count: 5_000,
    });

    expect(query).toMatchObject({
      filter: {
        patient: patientId,
        type: { $in: clinicalDetectionTypes },
        startedAt: { $gt: new Date('2026-08-29T08:00:00.000Z') },
      },
      count: 200,
    });
  });

  it('treats a date-only equality search as one UTC calendar day', () => {
    const query = clinicalObservationQuery({ patientId, date: '2026-08-29', count: Number.NaN });

    expect(query).toMatchObject({
      filter: {
        startedAt: {
          $gte: new Date('2026-08-29T00:00:00.000Z'),
          $lt: new Date('2026-08-30T00:00:00.000Z'),
        },
      },
      count: 50,
    });
  });
});
