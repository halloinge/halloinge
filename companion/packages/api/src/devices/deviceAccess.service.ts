import httpStatus from 'http-status';
import { ApiError, devicesService, usersService } from '@internetderdinge/api';
import DeviceCalendar from './deviceCalendar.model.js';

export interface PairedDeviceScope {
  patient: string;
  organization: string;
}

export interface RelatedCalendarQuery {
  limit?: string;
  page?: string;
  sortBy?: string;
}

export interface RelatedCalendarUpdate {
  date?: string;
  timeCategory?: string;
  instruction?: string;
  amount?: number;
  unit?: string;
  emptyStomach?: boolean;
  rrule?: {
    freq?: string;
    interval?: number;
    byweekday?: number[];
    dtstart?: string;
    until?: string;
    exclude?: string[];
  };
}

const calendarJson = (entry: any): Record<string, unknown> => {
  const value = typeof entry?.toJSON === 'function' ? entry.toJSON() : { ...entry };
  const id = value.id || value._id;
  return {
    ...value,
    ...(id ? { id: String(id) } : {}),
    _id: undefined,
    __v: undefined,
  };
};

const positiveInteger = (value: string | undefined, fallback: number, maximum: number): number => {
  const parsed = Number.parseInt(value || '', 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, maximum);
};

const calendarSort = (sortBy: string | undefined): Record<string, 1 | -1> => {
  const [requestedField, requestedOrder] = (sortBy || 'date:asc').split(':');
  const field = ['date', 'createdAt', 'updatedAt'].includes(requestedField) ? requestedField : 'date';
  return { [field]: requestedOrder === 'desc' ? -1 : 1 };
};

const relatedDeviceJson = (device: any): Record<string, unknown> => {
  const value = typeof device?.toJSON === 'function' ? device.toJSON() : device || {};
  const patientData = value.patientData;
  return {
    id: String(value.id || value._id || ''),
    deviceId: value.deviceId,
    kind: value.kind,
    name: value.name,
    patient: value.patient,
    organization: value.organization,
    meta: value.meta?.name ? { name: value.meta.name } : undefined,
    patientData: patientData
      ? {
          id: String(patientData.id || patientData._id || ''),
          meta: {
            firstName: patientData.meta?.firstName,
            lastName: patientData.meta?.lastName,
          },
        }
      : undefined,
  };
};

export const listRelatedDevices = async (scope: PairedDeviceScope) => {
  const result: any = await devicesService.queryDevicesByUser(
    {
      patient: scope.patient,
      organization: scope.organization,
    },
    {
      limit: 1000,
      populate: 'patientData',
    }
  );
  return {
    ...result,
    results: (result?.results || []).map(relatedDeviceJson),
  };
};

export const getRelatedDevice = async (scope: PairedDeviceScope, deviceId: string): Promise<any | null> => {
  const device: any = await devicesService.getById(deviceId);
  if (!device) return null;
  if (String(device.organization || '') !== scope.organization) return null;
  if (String(device.patient || '') !== scope.patient) return null;
  return device;
};

const validateScopePatient = async (scope: PairedDeviceScope): Promise<void> => {
  const patient: any = await usersService.getById(scope.patient);
  if (!patient || String(patient.organization || '') !== scope.organization) {
    throw new ApiError(httpStatus.FORBIDDEN, 'The paired patient is outside the device organization');
  }
};

export const listRelatedCalendars = async (scope: PairedDeviceScope, query: RelatedCalendarQuery) => {
  await validateScopePatient(scope);
  const limit = positiveInteger(query.limit, 100, 500);
  const page = positiveInteger(query.page, 1, 10_000);
  const skip = (page - 1) * limit;
  const filter = { patient: scope.patient };

  const [totalResults, entries] = await Promise.all([
    DeviceCalendar.countDocuments(filter).exec(),
    DeviceCalendar.find(filter)
      .sort(calendarSort(query.sortBy))
      .skip(skip)
      .limit(limit)
      .populate('medicationData.manufacturer')
      .populate('localMedicationData')
      .exec(),
  ]);

  return {
    results: entries.map(calendarJson),
    page,
    limit,
    totalPages: Math.ceil(totalResults / limit),
    totalResults,
  };
};

export const updateRelatedCalendar = async (
  scope: PairedDeviceScope,
  calendarId: string,
  update: RelatedCalendarUpdate
): Promise<Record<string, unknown> | null> => {
  await validateScopePatient(scope);
  const entry = await DeviceCalendar.findOneAndUpdate(
    {
      _id: calendarId,
      patient: scope.patient,
    },
    { $set: update },
    { new: true }
  ).exec();

  return entry ? calendarJson(entry) : null;
};
