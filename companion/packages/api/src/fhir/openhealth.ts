import { z } from 'zod';
import { Router } from 'express';
import { database } from '../auth/directory.js';
import { detectionCodeByType, resultCodeByStatus, FHIR_MEDIA_TYPE } from './fhir.constants.js';
import { authorizePatient, FhirAccessError, findClinicalObservation, recordFhirAudit } from './fhir.service.js';
import { patientResource } from './fhir.resources.js';
import type { DetectionEventLike, FhirBundle } from './fhir.types.js';

// OpenHealth FHIR-R4-observation/1 is a closed two-entry collection. Never
// spread native resources into this export. The native format includes more
// patient identifiers, model details, and device references.
const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
const berlinDay = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
const day = z.iso.date().refine((value) => value >= '0001-01-01' && value <= berlinDay(new Date()));
const id = z.string().regex(/^[a-f0-9]{24}$/);
const fields = z.object({
  patientId: id,
  eventId: id,
  first: name,
  last: name,
  birthDate: day,
  effective: day,
  type: z.enum(['fall', 'medication_intake']),
  result: z.enum(['confirmed', 'probable', 'uncertain', 'not_detected']),
});

export function openHealthBase(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.href !== value ||
    !value.endsWith('/')
  )
    throw new Error('Invalid OPENHEALTH_FHIR_BASE_URL');
  return value;
}

export function openHealthBundle(
  patient: Parameters<typeof patientResource>[0],
  event: DetectionEventLike,
  base: string,
): FhirBundle {
  openHealthBase(base);
  const started = new Date(event.startedAt);
  const parsed = fields.safeParse({
    patientId: String(patient._id || patient.id),
    eventId: String(event._id || event.id),
    first: patient.meta?.firstName,
    last: patient.meta?.lastName,
    birthDate: patientResource(patient).birthDate,
    effective: Number.isFinite(started.getTime()) ? berlinDay(started) : undefined,
    type: event.type,
    result: event.status,
  });
  if (
    !parsed.success ||
    parsed.data.effective < parsed.data.birthDate ||
    patient.status === 'deleted' ||
    String(event.patient) !== parsed.data.patientId
  ) {
    throw new FhirAccessError(422, 'invalid', 'Patient or observation does not meet the OpenHealth profile');
  }
  const { patientId, eventId, first, last, birthDate, effective, type, result } = parsed.data;
  const fullUrl = base + 'Patient/' + patientId;
  return {
    resourceType: 'Bundle',
    type: 'collection',
    entry: [
      {
        fullUrl,
        resource: {
          resourceType: 'Patient',
          id: patientId,
          name: [{ family: last, given: [first] }],
          birthDate,
        },
      },
      {
        fullUrl: base + 'Observation/' + eventId,
        resource: {
          resourceType: 'Observation',
          id: eventId,
          subject: { reference: fullUrl },
          status: 'final',
          effectiveDateTime: effective,
          code: { text: detectionCodeByType[type].display },
          valueString: resultCodeByStatus[result].display,
        },
      },
    ],
  };
}

// A short-lived, revocable permission to generate a local preview. It grants
// no access to third parties and is scoped to the current user and patient.
export const openHealth = Router({ mergeParams: true });
openHealth.use(async (req, res, next) => {
  const base = process.env.OPENHEALTH_FHIR_BASE_URL;
  if (!base) throw new FhirAccessError(404, 'not-found', 'OpenHealth preview disabled');
  if (req.auth?.type !== 'session') throw new FhirAccessError(403, 'forbidden', 'Interactive login required');
  const patient = await authorizePatient(req, String(req.params.id));
  if ((patient.category ?? patient.role) !== 'patient' || patient.status === 'deleted') {
    throw new FhirAccessError(404, 'not-found', 'Patient not found');
  }
  res.set('Cache-Control', 'private, no-store');
  res.locals.patient = patient;
  res.locals.scope = {
    owner: req.auth.sub,
    patient: String(patient._id || patient.id),
    organization: String(patient.organization),
    base: openHealthBase(base),
  };
  next();
});

const grants = () => database().collection('openHealthPreviews');
openHealth.post('/permission', async (req, res) => {
  if (req.body?.confirm !== true) throw new FhirAccessError(400, 'required', 'Explicit confirmation required');
  const scope = res.locals.scope;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await recordFhirAudit({ req, ...scope, action: 'C', resourceType: 'OpenHealthPreview' });
  await grants().updateOne(scope, { $set: { expiresAt } }, { upsert: true });
  res.json({ expiresAt });
});

openHealth.delete('/permission', async (req, res) => {
  const scope = res.locals.scope;
  await grants().deleteMany(scope);
  await recordFhirAudit({ req, ...scope, action: 'D', resourceType: 'OpenHealthPreview' });
  res.sendStatus(204);
});

openHealth.get('/Observation/:eventId', async (req, res) => {
  const { scope, patient } = res.locals;
  if (!(await grants().findOne({ ...scope, expiresAt: { $gt: new Date() } }))) {
    throw new FhirAccessError(403, 'forbidden', 'OpenHealth preview permission required');
  }
  const event = await findClinicalObservation(req.params.eventId);
  if (String(event.patient) !== scope.patient || (event.organization && String(event.organization) !== scope.organization)) {
    throw new FhirAccessError(404, 'not-found', 'Observation not found');
  }
  const bundle = openHealthBundle(patient, event, scope.base);
  await recordFhirAudit({ req, ...scope, resourceType: 'Bundle', resourceId: req.params.eventId });
  res.type(FHIR_MEDIA_TYPE).send(bundle);
});
