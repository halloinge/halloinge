import { randomUUID } from 'node:crypto';

import mongoose from 'mongoose';
import { Device, Organization, User, isAdmin, usersService } from '@internetderdinge/api';
import type { Request } from 'express';

import DetectionEvent from '../detectionEvents/detectionEvents.model.js';
import {
  AVATARMEDIKI_CODE_SYSTEM,
  PATIENT_IDENTIFIER_SYSTEM,
  clinicalDetectionTypes,
  detectionCodeByType,
} from './fhir.constants.js';
import FhirAuditEvent from './fhirAudit.model.js';

export class FhirAccessError extends Error {
  status: number;

  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'FhirAccessError';
    this.status = status;
    this.code = code;
  }
}

const authFor = (req: Request): Record<string, any> | undefined => (req as Request & { auth?: any }).auth;

const identifierValue = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'toString' in value) return String(value);
  return '';
};

const isObjectId = (value: string): boolean => mongoose.isValidObjectId(value);

export const patientIdFromReference = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const match = /^(?:Patient\/)?([a-f\d]{24})$/i.exec(trimmed);
  return match?.[1] || '';
};

export const observationIdFromReference = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const match = /^(?:Observation\/)?([a-f\d]{24})$/i.exec(trimmed);
  return match?.[1] || '';
};

const currentUserForOrganization = async (req: Request, organization: string) => {
  const auth = authFor(req);
  if (!auth?.sub) throw new FhirAccessError(401, 'login', 'Authentication is required');
  if (isAdmin(auth)) return { role: 'admin' } as const;
  const currentUser = await usersService.getUserByOwner(auth.sub, organization);
  if (!currentUser || ['invited', 'disabled', 'revoked'].includes(currentUser.status ?? '')) {
    throw new FhirAccessError(403, 'forbidden', 'The resource is outside the current organization');
  }
  return currentUser;
};

export const authorizePatient = async (req: Request, patientId: string) => {
  if (!isObjectId(patientId)) throw new FhirAccessError(400, 'invalid', 'Invalid Patient id');
  const patient: any = await usersService.getById(patientId);
  if (!patient) throw new FhirAccessError(404, 'not-found', 'Patient not found');
  const organization = identifierValue(patient.organization);
  const currentUser = await currentUserForOrganization(req, organization);
  if (currentUser.role === 'onlyself') {
    const currentUserId = identifierValue(currentUser.id || currentUser._id);
    if (currentUserId !== patientId) {
      throw new FhirAccessError(403, 'forbidden', 'Self-service users can only access their own record');
    }
  }
  return patient;
};

export const authorizeOrganization = async (req: Request, organizationId: string) => {
  if (!isObjectId(organizationId)) throw new FhirAccessError(400, 'invalid', 'Invalid Organization id');
  const organization = await Organization.findById(organizationId);
  if (!organization) throw new FhirAccessError(404, 'not-found', 'Organization not found');
  await currentUserForOrganization(req, organizationId);
  return organization;
};

export const authorizeDevice = async (req: Request, deviceId: string) => {
  if (!isObjectId(deviceId)) throw new FhirAccessError(400, 'invalid', 'Invalid Device id');
  const device: any = await Device.findById(deviceId);
  if (!device) throw new FhirAccessError(404, 'not-found', 'Device not found');
  const patient = identifierValue(device.patient);
  if (patient) await authorizePatient(req, patient);
  else await currentUserForOrganization(req, identifierValue(device.organization));
  return device;
};

export const findAuthorizedPatients = async (req: Request, input: { id?: string; identifier?: string }) => {
  let patients: any[];
  if (input.id) {
    if (!isObjectId(input.id)) return [];
    const patient = await User.findById(input.id);
    patients = patient ? [patient] : [];
  } else if (input.identifier) {
    const separator = input.identifier.indexOf('|');
    const system = separator >= 0 ? input.identifier.slice(0, separator) : '';
    const value = separator >= 0 ? input.identifier.slice(separator + 1) : input.identifier;
    if (!value.trim()) return [];
    const normalizedValue = value.trim();
    if (system === PATIENT_IDENTIFIER_SYSTEM) {
      if (!isObjectId(normalizedValue)) return [];
      const patient = await User.findById(normalizedValue);
      patients = patient ? [patient] : [];
    } else {
      const identifierFilter = system
        ? { $elemMatch: { system, value: normalizedValue } }
        : { $elemMatch: { value: normalizedValue } };
      const filters: Record<string, unknown>[] = [{ 'meta.fhirIdentifiers': identifierFilter }];
      if (!system && isObjectId(normalizedValue)) filters.push({ _id: normalizedValue });
      patients = await User.find(filters.length === 1 ? filters[0] : { $or: filters }).limit(50);
    }
  } else {
    throw new FhirAccessError(400, 'required', 'Patient search requires _id or identifier');
  }

  const authorized: any[] = [];
  for (const patient of patients) {
    try {
      await authorizePatient(req, identifierValue(patient._id || patient.id));
      authorized.push(patient);
    } catch (error) {
      if (!(error instanceof FhirAccessError) || error.status < 403 || error.status >= 500) throw error;
    }
  }
  return authorized;
};

const codeToDetectionType = (value: string | undefined): string | undefined => {
  if (!value) return undefined;
  const separator = value.lastIndexOf('|');
  const system = separator >= 0 ? value.slice(0, separator) : '';
  const code = separator >= 0 ? value.slice(separator + 1) : value;
  if (system && system !== AVATARMEDIKI_CODE_SYSTEM) return undefined;
  return Object.entries(detectionCodeByType).find(([, candidate]) => candidate.code === code)?.[0];
};

const dateFilter = (value: string | undefined): Record<string, Date> => {
  if (!value) return {};
  const prefix = /^(ge|gt|le|lt|eq)/.exec(value)?.[1] || 'eq';
  const rawDate = prefix === 'eq' && !value.startsWith('eq') ? value : value.slice(prefix.length);
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) throw new FhirAccessError(400, 'invalid', 'Invalid Observation date');

  if (prefix === 'ge') return { $gte: parsed };
  if (prefix === 'gt') return { $gt: parsed };
  if (prefix === 'le') return { $lte: parsed };
  if (prefix === 'lt') return { $lt: parsed };
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    const next = new Date(`${rawDate}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return { $gte: new Date(`${rawDate}T00:00:00.000Z`), $lt: next };
  }
  return { $eq: parsed };
};

export const findClinicalObservations = async (input: {
  patientId: string;
  code?: string;
  date?: string;
  count?: number;
}) => {
  const query = clinicalObservationQuery(input);
  if (!query) return [];
  return DetectionEvent.find(query.filter).sort({ startedAt: -1 }).limit(query.count).lean();
};

export const clinicalObservationQuery = (input: {
  patientId: string;
  code?: string;
  date?: string;
  count?: number;
}): { filter: Record<string, unknown>; count: number } | null => {
  const type = codeToDetectionType(input.code);
  if (input.code && !type) return null;
  const dates = dateFilter(input.date);
  const filter: Record<string, unknown> = {
    patient: input.patientId,
    type: type || { $in: clinicalDetectionTypes },
  };
  if (Object.keys(dates).length) filter.startedAt = dates;
  const requestedCount = Number.isFinite(input.count) ? Math.trunc(input.count as number) : 50;
  const count = Math.max(1, Math.min(requestedCount || 50, 200));
  return { filter, count };
};

export const findClinicalObservation = async (eventId: string) => {
  if (!isObjectId(eventId)) throw new FhirAccessError(400, 'invalid', 'Invalid Observation id');
  const event: any = await DetectionEvent.findOne({
    _id: eventId,
    type: { $in: clinicalDetectionTypes },
  }).lean();
  if (!event) throw new FhirAccessError(404, 'not-found', 'Observation not found');
  return event;
};

export const recordFhirAudit = async (input: {
  req: Request;
  action?: 'C' | 'D' | 'R';
  resourceType: string;
  resourceId?: string;
  patient?: unknown;
  organization?: unknown;
}) => {
  const auth = authFor(input.req);
  const query = input.req.originalUrl.includes('?') ? input.req.originalUrl.split('?')[1] : undefined;
  await FhirAuditEvent.create({
    requestId: String(input.req.headers['x-request-id'] || input.req.headers['x-correlation-id'] || randomUUID()),
    action: input.action ?? 'R',
    outcome: 'success',
    requestor: String(auth?.sub || auth?.id || 'unknown'),
    ...(identifierValue(input.organization) ? { organization: identifierValue(input.organization) } : {}),
    ...(identifierValue(input.patient) ? { patient: identifierValue(input.patient) } : {}),
    resourceType: input.resourceType,
    ...(input.resourceId ? { resourceId: input.resourceId } : {}),
    ...(query ? { query: query.slice(0, 2000) } : {}),
    sourceAddress: input.req.ip,
  });
};
