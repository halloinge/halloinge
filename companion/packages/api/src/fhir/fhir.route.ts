import { openHealth } from './openhealth.js';
import type { RouteRequest as Request } from '../types/routeRequest.js';
import { Router } from 'express';
import type { NextFunction, Response } from 'express';
import { auth } from '@internetderdinge/api';

import {
  capabilityStatement,
  clinicalCodeSystem,
  detectionObservationStructureDefinition,
  detectionResultValueSet,
  detectionValueSet,
  deviceResource,
  observationResource,
  operationOutcome,
  organizationResource,
  patientResource,
  provenanceResource,
  searchBundle,
} from './fhir.resources.js';
import { FHIR_MEDIA_TYPE, publicFhirBaseUrl } from './fhir.constants.js';
import {
  FhirAccessError,
  authorizeDevice,
  authorizeOrganization,
  authorizePatient,
  findAuthorizedPatients,
  findClinicalObservation,
  findClinicalObservations,
  observationIdFromReference,
  patientIdFromReference,
  recordFhirAudit,
} from './fhir.service.js';

const router = Router();

const fhirResponse = (res: Response, resource: unknown, status = 200) =>
  res
    .status(status)
    .type(FHIR_MEDIA_TYPE)
    .set({
      'cache-control': 'private, no-store',
      vary: 'Authorization, X-API-Key',
      'x-content-type-options': 'nosniff',
    })
    .send(resource);

const asyncRoute =
  (handler: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res)).catch(next);
  };

const queryString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

router.get('/metadata', (_req, res) => fhirResponse(res, capabilityStatement()));
router.get('/CodeSystem/avatarmediki-clinical-codes', (_req, res) => fhirResponse(res, clinicalCodeSystem()));
router.get('/ValueSet/avatarmediki-detection-codes', (_req, res) => fhirResponse(res, detectionValueSet()));
router.get('/ValueSet/avatarmediki-detection-result-codes', (_req, res) => fhirResponse(res, detectionResultValueSet()));
router.get('/StructureDefinition/avatarmediki-detection-observation', (_req, res) =>
  fhirResponse(res, detectionObservationStructureDefinition()),
);

router.use(auth('getUsers'));
router.use('/Patient/:id/openhealth', openHealth);

router.get(
  '/Patient',
  asyncRoute(async (req, res) => {
    const patients = await findAuthorizedPatients(req, {
      id: queryString(req.query._id),
      identifier: queryString(req.query.identifier),
    });
    await Promise.all(
      patients.map((patient) =>
        recordFhirAudit({
          req,
          resourceType: 'Patient',
          resourceId: String(patient._id || patient.id),
          patient: patient._id || patient.id,
          organization: patient.organization,
        }),
      ),
    );
    fhirResponse(
      res,
      searchBundle(patients.map(patientResource), `${publicFhirBaseUrl()}/Patient?${req.url.split('?')[1] || ''}`),
    );
  }),
);

router.get(
  '/Patient/:id',
  asyncRoute(async (req, res) => {
    const patient: any = await authorizePatient(req, req.params.id);
    await recordFhirAudit({
      req,
      resourceType: 'Patient',
      resourceId: req.params.id,
      patient: patient._id || patient.id,
      organization: patient.organization,
    });
    fhirResponse(res, patientResource(patient));
  }),
);

router.get(
  '/Organization/:id',
  asyncRoute(async (req, res) => {
    const organization: any = await authorizeOrganization(req, req.params.id);
    await recordFhirAudit({
      req,
      resourceType: 'Organization',
      resourceId: req.params.id,
      organization: organization._id || organization.id,
    });
    fhirResponse(res, organizationResource(organization));
  }),
);

router.get(
  '/Device/:id',
  asyncRoute(async (req, res) => {
    const device: any = await authorizeDevice(req, req.params.id);
    await recordFhirAudit({
      req,
      resourceType: 'Device',
      resourceId: req.params.id,
      patient: device.patient,
      organization: device.organization,
    });
    fhirResponse(res, deviceResource(device));
  }),
);

router.get(
  '/Observation',
  asyncRoute(async (req, res) => {
    const patientId = patientIdFromReference(req.query.patient);
    if (!patientId) throw new FhirAccessError(400, 'required', 'Observation search requires patient=Patient/{id}');
    const patient: any = await authorizePatient(req, patientId);
    const events: any[] = await findClinicalObservations({
      patientId,
      code: queryString(req.query.code),
      date: queryString(req.query.date),
      count: Number(queryString(req.query._count) || 50),
    });
    await recordFhirAudit({
      req,
      resourceType: 'Observation',
      patient: patientId,
      organization: patient.organization,
    });
    fhirResponse(
      res,
      searchBundle(events.map(observationResource), `${publicFhirBaseUrl()}/Observation?${req.url.split('?')[1] || ''}`),
    );
  }),
);

router.get(
  '/Observation/:id',
  asyncRoute(async (req, res) => {
    const event: any = await findClinicalObservation(req.params.id);
    const patient: any = await authorizePatient(req, String(event.patient));
    await recordFhirAudit({
      req,
      resourceType: 'Observation',
      resourceId: req.params.id,
      patient: event.patient,
      organization: patient.organization,
    });
    fhirResponse(res, observationResource(event));
  }),
);

router.get(
  '/Provenance',
  asyncRoute(async (req, res) => {
    const observationId = observationIdFromReference(req.query.target);
    if (!observationId) {
      throw new FhirAccessError(400, 'required', 'Provenance search requires target=Observation/{id}');
    }
    const event: any = await findClinicalObservation(observationId);
    const patient: any = await authorizePatient(req, String(event.patient));
    await recordFhirAudit({
      req,
      resourceType: 'Provenance',
      resourceId: `${observationId}-provenance`,
      patient: event.patient,
      organization: patient.organization,
    });
    fhirResponse(
      res,
      searchBundle([provenanceResource(event)], `${publicFhirBaseUrl()}/Provenance?target=Observation/${observationId}`),
    );
  }),
);

router.get(
  '/Provenance/:id',
  asyncRoute(async (req, res) => {
    const match = /^([a-f\d]{24})-provenance$/i.exec(req.params.id);
    if (!match) throw new FhirAccessError(400, 'invalid', 'Invalid Provenance id');
    const event: any = await findClinicalObservation(match[1]);
    const patient: any = await authorizePatient(req, String(event.patient));
    await recordFhirAudit({
      req,
      resourceType: 'Provenance',
      resourceId: req.params.id,
      patient: event.patient,
      organization: patient.organization,
    });
    fhirResponse(res, provenanceResource(event));
  }),
);

router.use((_req, res) => fhirResponse(res, operationOutcome('not-found', 'FHIR endpoint not found'), 404));

router.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof FhirAccessError) {
    fhirResponse(res, operationOutcome(error.code, error.message), error.status);
    return;
  }
  fhirResponse(res, operationOutcome('exception', 'Unable to process the FHIR request'), 500);
});

export default router;
