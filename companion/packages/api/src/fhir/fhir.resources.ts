import {
  AVATARMEDIKI_CODE_SYSTEM,
  AVATARMEDIKI_DETECTION_PROFILE,
  AVATARMEDIKI_DETECTION_RESULT_VALUE_SET,
  AVATARMEDIKI_DETECTION_VALUE_SET,
  DETECTION_RUN_IDENTIFIER_SYSTEM,
  DEVICE_IDENTIFIER_SYSTEM,
  FHIR_IMPLEMENTATION_VERSION,
  FHIR_MEDIA_TYPE,
  FHIR_VERSION,
  ORGANIZATION_IDENTIFIER_SYSTEM,
  PATIENT_IDENTIFIER_SYSTEM,
  detectionCodeByType,
  publicFhirBaseUrl,
  resultCodeByStatus,
} from './fhir.constants.js';
import type { DetectionEventLike, FhirBundle, FhirResource } from './fhir.types.js';

type Identifier = {
  system?: string;
  value?: string;
  use?: string;
  type?: Record<string, unknown>;
};

type ResourceLike = {
  _id?: unknown;
  id?: unknown;
  name?: string;
  email?: string;
  status?: string;
  role?: string;
  category?: string;
  organization?: unknown;
  patient?: unknown;
  deviceId?: string;
  kind?: string;
  meta?: Record<string, unknown>;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

const identifierValue = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'toString' in value) return String(value);
  return '';
};

const isoDateTime = (value: Date | string | undefined): string | undefined => {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

const isoBirthDate = (value: unknown): string | undefined => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value !== 'string') return undefined;
  const exact = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  if (exact) return exact[1];
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
};

const validIdentifierSystem = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:', 'urn:'].includes(url.protocol);
  } catch {
    return false;
  }
};

export const externalIdentifiers = (meta: Record<string, unknown> | undefined): Identifier[] => {
  if (!Array.isArray(meta?.fhirIdentifiers)) return [];
  return meta.fhirIdentifiers.flatMap((candidate): Identifier[] => {
    if (!candidate || typeof candidate !== 'object') return [];
    const value = candidate as Record<string, unknown>;
    if (!validIdentifierSystem(value.system) || typeof value.value !== 'string' || !value.value.trim()) return [];
    return [
      {
        system: value.system,
        value: value.value.trim().slice(0, 500),
        ...(typeof value.use === 'string' ? { use: value.use } : {}),
        ...(value.type && typeof value.type === 'object' ? { type: value.type as Record<string, unknown> } : {}),
      },
    ];
  });
};

const resourceMeta = (value: ResourceLike | DetectionEventLike) => {
  const lastUpdated = isoDateTime(value.updatedAt || value.createdAt);
  return lastUpdated ? { lastUpdated } : undefined;
};

const fhirGender = (value: unknown): 'female' | 'male' | 'other' | 'unknown' | undefined => {
  if (value === 'female' || value === 'male') return value;
  if (value === 'divers' || value === 'other' || value === 'non-binary') return 'other';
  if (value === 'unknown') return 'unknown';
  return undefined;
};

export const patientResource = (patient: ResourceLike): FhirResource => {
  const id = identifierValue(patient._id || patient.id);
  const meta = patient.meta || {};
  const given = typeof meta.firstName === 'string' ? meta.firstName.trim() : '';
  const family = typeof meta.lastName === 'string' ? meta.lastName.trim() : '';
  const gender = fhirGender(meta.gender);
  const birthDate = isoBirthDate(meta.birthdate);
  const organization = identifierValue(patient.organization);

  return {
    resourceType: 'Patient',
    id,
    ...(resourceMeta(patient) ? { meta: resourceMeta(patient) } : {}),
    identifier: [{ system: PATIENT_IDENTIFIER_SYSTEM, value: id }, ...externalIdentifiers(meta)],
    active: patient.status !== 'deleted',
    ...(given || family
      ? {
          name: [
            {
              use: 'official',
              ...(family ? { family } : {}),
              ...(given ? { given: [given] } : {}),
            },
          ],
        }
      : {}),
    ...(gender ? { gender } : {}),
    ...(birthDate ? { birthDate } : {}),
    ...(organization ? { managingOrganization: { reference: `Organization/${organization}` } } : {}),
  };
};

export const organizationResource = (organization: ResourceLike): FhirResource => {
  const id = identifierValue(organization._id || organization.id);
  const meta = organization.meta || {};
  const line = typeof meta.street === 'string' && meta.street.trim() ? [meta.street.trim()] : undefined;
  const postalCode = typeof meta.postal === 'string' ? meta.postal.trim() : undefined;
  const city = typeof meta.city === 'string' ? meta.city.trim() : undefined;
  const country = typeof meta.country === 'string' ? meta.country.trim() : undefined;

  return {
    resourceType: 'Organization',
    id,
    ...(resourceMeta(organization) ? { meta: resourceMeta(organization) } : {}),
    identifier: [{ system: ORGANIZATION_IDENTIFIER_SYSTEM, value: id }, ...externalIdentifiers(meta)],
    active: true,
    ...(organization.name ? { name: organization.name } : {}),
    ...(line || postalCode || city || country
      ? {
          address: [
            {
              ...(line ? { line } : {}),
              ...(postalCode ? { postalCode } : {}),
              ...(city ? { city } : {}),
              ...(country ? { country } : {}),
            },
          ],
        }
      : {}),
  };
};

export const deviceResource = (device: ResourceLike): FhirResource => {
  const id = identifierValue(device._id || device.id);
  const patient = identifierValue(device.patient);
  const organization = identifierValue(device.organization);
  const identifiers: Identifier[] = [{ system: DEVICE_IDENTIFIER_SYSTEM, value: id }];
  if (device.deviceId?.trim()) {
    identifiers.push({ system: `${DEVICE_IDENTIFIER_SYSTEM}/serial`, value: device.deviceId.trim() });
  }

  return {
    resourceType: 'Device',
    id,
    ...(resourceMeta(device) ? { meta: resourceMeta(device) } : {}),
    identifier: identifiers,
    status: 'active',
    ...(device.kind ? { type: { text: device.kind } } : { type: { text: 'AvatarMediKi device' } }),
    ...(patient ? { patient: { reference: `Patient/${patient}` } } : {}),
    ...(organization ? { owner: { reference: `Organization/${organization}` } } : {}),
  };
};

const confidenceComponent = (code: string, display: string, confidence: number | null | undefined) => {
  if (typeof confidence !== 'number' || !Number.isFinite(confidence)) return undefined;
  const bounded = Math.max(0, Math.min(confidence, 1));
  return {
    code: { coding: [{ system: AVATARMEDIKI_CODE_SYSTEM, code, display }] },
    valueQuantity: {
      value: Math.round(bounded * 10_000) / 100,
      unit: '%',
      system: 'http://unitsofmeasure.org',
      code: '%',
    },
  };
};

export const observationResource = (event: DetectionEventLike): FhirResource => {
  const id = identifierValue(event._id || event.id);
  const patient = identifierValue(event.patient);
  const device = identifierValue(event.device);
  const detection = detectionCodeByType[event.type] || {
    code: event.type.replace(/_/g, '-'),
    display: event.type,
  };
  const result = resultCodeByStatus[event.status] || {
    code: 'unknown',
    display: 'Unknown assessment result',
  };
  const component = [
    confidenceComponent('local-confidence', 'Local model confidence', event.localConfidence),
    confidenceComponent('ai-confidence', 'AI assessment confidence', event.aiConfidence),
  ].filter(Boolean);

  return {
    resourceType: 'Observation',
    id,
    meta: {
      profile: [AVATARMEDIKI_DETECTION_PROFILE],
      ...(resourceMeta(event) || {}),
    },
    identifier: [{ system: DETECTION_RUN_IDENTIFIER_SYSTEM, value: event.runId }],
    status: event.status === 'failed' ? 'entered-in-error' : 'final',
    category: [
      {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/observation-category',
            code: 'activity',
            display: 'Activity',
          },
        ],
      },
    ],
    code: { coding: [{ system: AVATARMEDIKI_CODE_SYSTEM, ...detection }], text: detection.display },
    subject: { reference: `Patient/${patient}` },
    effectivePeriod: {
      start: isoDateTime(event.startedAt),
      end: isoDateTime(event.endedAt),
    },
    issued: isoDateTime(event.endedAt),
    method: {
      coding: [
        {
          system: AVATARMEDIKI_CODE_SYSTEM,
          code: 'automated-video-analysis',
          display: 'Automated video analysis',
        },
      ],
    },
    device: { reference: `Device/${device}` },
    valueCodeableConcept: {
      coding: [{ system: AVATARMEDIKI_CODE_SYSTEM, ...result }],
      text: result.display,
    },
    ...(component.length ? { component } : {}),
    ...(event.summary ? { note: [{ text: event.summary }] } : {}),
  };
};

export const provenanceResource = (event: DetectionEventLike): FhirResource => {
  const eventId = identifierValue(event._id || event.id);
  const device = identifierValue(event.device);
  const organization = identifierValue(event.organization);
  const model = typeof event.aiUsage?.model === 'string' ? event.aiUsage.model : undefined;

  return {
    resourceType: 'Provenance',
    id: `${eventId}-provenance`,
    target: [{ reference: `Observation/${eventId}` }],
    occurredPeriod: {
      start: isoDateTime(event.startedAt),
      end: isoDateTime(event.endedAt),
    },
    recorded: isoDateTime(event.createdAt || event.endedAt),
    activity: {
      coding: [
        {
          system: AVATARMEDIKI_CODE_SYSTEM,
          code: 'automated-assessment',
          display: 'Automated clinical assessment',
        },
      ],
    },
    agent: [
      {
        type: { text: 'Authoring device' },
        who: { reference: `Device/${device}` },
        ...(organization ? { onBehalfOf: { reference: `Organization/${organization}` } } : {}),
      },
    ],
    ...(model
      ? {
          entity: [
            {
              role: 'source',
              what: {
                identifier: {
                  system: `${AVATARMEDIKI_CODE_SYSTEM}/algorithm`,
                  value: model,
                },
                display: 'Assessment model',
              },
            },
          ],
        }
      : {}),
  };
};

const localReference = (value: string, resourceType: 'Device' | 'Organization' | 'Patient'): string => {
  const prefix = `${resourceType}/`;
  if (!value.startsWith(prefix) || !/^[A-Za-z0-9.-]{1,64}$/.test(value.slice(prefix.length))) {
    throw new Error(`Invalid upstream ${resourceType} reference`);
  }
  return value;
};

export const detectionExportTransactionBundle = (
  event: DetectionEventLike,
  references: { patient: string; device: string; organization?: string },
): FhirBundle => {
  const eventId = identifierValue(event._id || event.id);
  if (!/^[A-Za-z0-9\-.]{1,64}$/.test(eventId)) throw new Error('Detection event requires a valid FHIR id');
  const patient = localReference(references.patient, 'Patient');
  const device = localReference(references.device, 'Device');
  const organization = references.organization ? localReference(references.organization, 'Organization') : undefined;
  const observation = observationResource(event);
  observation.subject = { reference: patient };
  observation.device = { reference: device };
  const provenance = provenanceResource(event);
  provenance.target = [{ reference: `Observation/${eventId}` }];
  provenance.agent = [
    {
      type: { text: 'Authoring device' },
      who: { reference: device },
      ...(organization ? { onBehalfOf: { reference: organization } } : {}),
    },
  ];

  return {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: [
      {
        resource: observation,
        request: { method: 'PUT', url: `Observation/${eventId}` },
      },
      {
        resource: provenance,
        request: { method: 'PUT', url: `Provenance/${eventId}-provenance` },
      },
    ],
  };
};

export const searchBundle = (resources: FhirResource[], selfUrl: string): FhirBundle => ({
  resourceType: 'Bundle',
  type: 'searchset',
  total: resources.length,
  link: [{ relation: 'self', url: selfUrl }],
  entry: resources.map((resource) => ({
    fullUrl: `${publicFhirBaseUrl()}/${resource.resourceType}/${resource.id}`,
    resource,
    search: { mode: 'match' },
  })),
});

export const capabilityStatement = (): FhirResource => ({
  resourceType: 'CapabilityStatement',
  id: 'avatarmediki-fhir-r4',
  url: `${publicFhirBaseUrl()}/metadata`,
  version: FHIR_IMPLEMENTATION_VERSION,
  name: 'AvatarMediKiFHIRR4CapabilityStatement',
  title: 'AvatarMediKi FHIR R4 API',
  status: 'active',
  experimental: false,
  date: '2026-08-29',
  publisher: 'Hallo Inge',
  kind: 'instance',
  software: { name: 'AvatarMediKi Companion API', version: FHIR_IMPLEMENTATION_VERSION },
  implementation: { description: 'AvatarMediKi clinical event API', url: publicFhirBaseUrl() },
  fhirVersion: FHIR_VERSION,
  format: [FHIR_MEDIA_TYPE],
  rest: [
    {
      mode: 'server',
      documentation:
        'Read-only FHIR R4 endpoint for patient-scoped AvatarMediKi detection observations and provenance. Raw images and AI debug payloads are never exposed.',
      security: {
        cors: true,
        service: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/restful-security-service',
                code: 'OAuth',
                display: 'OAuth',
              },
            ],
          },
        ],
        description: 'OAuth 2.0 bearer tokens or organization API keys; patient access is organization-scoped.',
      },
      resource: [
        {
          type: 'Patient',
          interaction: [{ code: 'read' }, { code: 'search-type' }],
          searchParam: [
            { name: '_id', type: 'token', documentation: 'AvatarMediKi patient resource id' },
            { name: 'identifier', type: 'token', documentation: 'Configured patient identifier' },
          ],
        },
        {
          type: 'Organization',
          interaction: [{ code: 'read' }],
        },
        {
          type: 'Device',
          interaction: [{ code: 'read' }],
        },
        {
          type: 'Observation',
          supportedProfile: [AVATARMEDIKI_DETECTION_PROFILE],
          interaction: [{ code: 'read' }, { code: 'search-type' }],
          searchParam: [
            { name: 'patient', type: 'reference' },
            { name: 'code', type: 'token' },
            { name: 'date', type: 'date' },
            { name: '_count', type: 'number' },
          ],
        },
        {
          type: 'Provenance',
          interaction: [{ code: 'read' }, { code: 'search-type' }],
          searchParam: [{ name: 'target', type: 'reference' }],
        },
      ],
    },
  ],
});

export const clinicalCodeSystem = (): FhirResource => ({
  resourceType: 'CodeSystem',
  id: 'avatarmediki-clinical-codes',
  url: AVATARMEDIKI_CODE_SYSTEM,
  version: FHIR_IMPLEMENTATION_VERSION,
  name: 'AvatarMediKiClinicalCodes',
  status: 'active',
  experimental: false,
  date: '2026-08-29',
  publisher: 'Hallo Inge',
  content: 'complete',
  caseSensitive: true,
  concept: [
    ...Object.values(detectionCodeByType),
    ...Object.values(resultCodeByStatus),
    { code: 'local-confidence', display: 'Local model confidence' },
    { code: 'ai-confidence', display: 'AI assessment confidence' },
    { code: 'automated-video-analysis', display: 'Automated video analysis' },
    { code: 'automated-assessment', display: 'Automated clinical assessment' },
  ],
});

export const detectionValueSet = (): FhirResource => ({
  resourceType: 'ValueSet',
  id: 'avatarmediki-detection-codes',
  url: AVATARMEDIKI_DETECTION_VALUE_SET,
  version: FHIR_IMPLEMENTATION_VERSION,
  name: 'AvatarMediKiDetectionCodes',
  status: 'active',
  compose: {
    include: [
      {
        system: AVATARMEDIKI_CODE_SYSTEM,
        concept: Object.values(detectionCodeByType),
      },
    ],
  },
});

export const detectionResultValueSet = (): FhirResource => ({
  resourceType: 'ValueSet',
  id: 'avatarmediki-detection-result-codes',
  url: AVATARMEDIKI_DETECTION_RESULT_VALUE_SET,
  version: FHIR_IMPLEMENTATION_VERSION,
  name: 'AvatarMediKiDetectionResultCodes',
  status: 'active',
  compose: {
    include: [
      {
        system: AVATARMEDIKI_CODE_SYSTEM,
        concept: Object.values(resultCodeByStatus),
      },
    ],
  },
});

export const detectionObservationStructureDefinition = (): FhirResource => ({
  resourceType: 'StructureDefinition',
  id: 'avatarmediki-detection-observation',
  url: AVATARMEDIKI_DETECTION_PROFILE,
  version: FHIR_IMPLEMENTATION_VERSION,
  name: 'AvatarMediKiDetectionObservation',
  title: 'AvatarMediKi Detection Observation',
  status: 'active',
  experimental: false,
  date: '2026-08-29',
  publisher: 'Hallo Inge',
  description:
    'A device-generated detection result. It is not a diagnosis or a professional medication-administration record.',
  fhirVersion: FHIR_VERSION,
  kind: 'resource',
  abstract: false,
  type: 'Observation',
  baseDefinition: 'http://hl7.org/fhir/StructureDefinition/Observation',
  derivation: 'constraint',
  differential: {
    element: [
      { id: 'Observation', path: 'Observation' },
      { id: 'Observation.identifier', path: 'Observation.identifier', min: 1 },
      {
        id: 'Observation.code',
        path: 'Observation.code',
        binding: { strength: 'required', valueSet: AVATARMEDIKI_DETECTION_VALUE_SET },
      },
      {
        id: 'Observation.subject',
        path: 'Observation.subject',
        min: 1,
        max: '1',
        type: [{ code: 'Reference', targetProfile: ['http://hl7.org/fhir/StructureDefinition/Patient'] }],
      },
      { id: 'Observation.effective[x]', path: 'Observation.effective[x]', min: 1 },
      {
        id: 'Observation.device',
        path: 'Observation.device',
        min: 1,
        max: '1',
        type: [{ code: 'Reference', targetProfile: ['http://hl7.org/fhir/StructureDefinition/Device'] }],
      },
      {
        id: 'Observation.value[x]',
        path: 'Observation.value[x]',
        min: 1,
        max: '1',
        type: [{ code: 'CodeableConcept' }],
        binding: { strength: 'required', valueSet: AVATARMEDIKI_DETECTION_RESULT_VALUE_SET },
      },
    ],
  },
});

export const operationOutcome = (
  code: string,
  diagnostics: string,
  severity: 'error' | 'fatal' | 'information' | 'warning' = 'error',
): FhirResource => ({
  resourceType: 'OperationOutcome',
  issue: [{ severity, code, diagnostics }],
});
