import httpStatus from 'http-status';
import { calendarFuturePoints } from '@halloinge/helpers';
import { matchAnaboxRemovals } from './anabox.events.js';
import { intakeOccurrenceKey } from './intakeSchedule.js';
import { ApiError } from '@internetderdinge/api';
import * as appsService from './apps.service.js';
import { decryptAnaboxApiKey, encryptAnaboxApiKey, type EncryptedAnaboxApiKey } from './anabox.crypto.js';

type MemoAccount = {
  email?: string;
};

type MemoOrganization = {
  id?: string;
  _id?: string;
  name?: string;
};

type MemoUser = {
  id?: string;
  _id?: string;
  name?: string;
  email?: string;
  role?: string;
  category?: string;
  meta?: { firstName?: string; lastName?: string };
};

type MemoDevice = { id?: string; _id?: string; kind: string };
type MemoDeviceEvents = { device?: MemoDevice; success?: boolean; message?: unknown };

export type AnaboxOrganization = {
  organizationId: string;
  organizationName: string;
};

type Paginated<T> = { results?: T[] } | T[];

export type AnaboxUser = {
  organizationId: string;
  userId: string;
  userName: string;
};

const memoBaseUrl = (): URL => {
  const configured = process.env.ANABOX_MEMO_API_URL?.trim() || 'https://api.memo.wirewire.de/v1/';
  const url = new URL(configured.endsWith('/') ? configured : `${configured}/`);
  if (
    url.protocol !== 'https:' &&
    !(process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname))
  ) {
    throw new Error('ANABOX_MEMO_API_URL must use HTTPS');
  }
  return url;
};

const results = <T>(response: Paginated<T>): T[] => (Array.isArray(response) ? response : response.results || []);

const memoRequest = async <T>(path: string, apiKey: string, query?: Record<string, string>): Promise<T> => {
  const target = new URL(path.replace(/^\//, ''), memoBaseUrl());
  Object.entries(query || {}).forEach(([key, value]) => target.searchParams.set(key, value));

  let response: globalThis.Response;
  try {
    response = await fetch(target, {
      headers: { accept: 'application/json', 'x-api-key': apiKey },
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new ApiError(httpStatus.BAD_GATEWAY, 'ANABOX smart API is currently unavailable');
  }

  if (response.status === httpStatus.UNAUTHORIZED || response.status === httpStatus.FORBIDDEN) {
    throw new ApiError(httpStatus.UNAUTHORIZED, 'The ANABOX smart API key is invalid or has expired');
  }
  if (!response.ok) {
    throw new ApiError(httpStatus.BAD_GATEWAY, `ANABOX smart API returned HTTP ${response.status}`);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(httpStatus.BAD_GATEWAY, 'ANABOX smart API returned an invalid response');
  }
};

const identifier = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'string') return value.id;
  if (value && typeof value === 'object' && '_id' in value && typeof value._id === 'string') return value._id;
  return '';
};

const userName = (user: MemoUser): string => {
  const metaName = `${user.meta?.firstName || ''} ${user.meta?.lastName || ''}`.trim();
  return metaName || user.name || user.email || 'ANABOX smart patient';
};

export const discoverAnabox = async (apiKey: string) => {
  const [account, organizationsResponse] = await Promise.all([
    memoRequest<MemoAccount>('accounts/current', apiKey),
    memoRequest<Paginated<MemoOrganization>>('organizations', apiKey),
  ]);
  const organizations = results(organizationsResponse).flatMap((organization): AnaboxOrganization[] => {
    const organizationId = identifier(organization);
    if (!organizationId) return [];
    return [{ organizationId, organizationName: organization.name?.trim() || organizationId }];
  });

  if (!organizations.length) {
    throw new ApiError(httpStatus.NOT_FOUND, 'No organization is available for this ANABOX smart API key');
  }

  const userGroups = await Promise.all(
    organizations.map(async ({ organizationId }) => {
      const usersResponse = await memoRequest<Paginated<MemoUser>>('users', apiKey, {
        organization: organizationId,
        limit: '10000',
      });
      return results(usersResponse).flatMap((user): AnaboxUser[] => {
        const userId = identifier(user);
        if (!userId) return [];
        return [{ organizationId, userId, userName: userName(user) }];
      });
    }),
  );
  const users = userGroups.flat();

  if (!users.length) {
    throw new ApiError(httpStatus.NOT_FOUND, 'No user is available for this ANABOX smart API key');
  }

  const selectableOrganizations = organizations.filter(({ organizationId }) =>
    users.some((user) => user.organizationId === organizationId),
  );

  return { account, organizations: selectableOrganizations, users };
};

const statusFor = (entry: any) => {
  const anabox = entry?.anabox;
  const connected = Boolean(anabox?.externalPatientId && anabox?.apiKeyCiphertext);
  return {
    connected,
    ...(connected
      ? {
          organizationId: anabox.externalOrganizationId,
          organizationName: anabox.externalOrganizationName || anabox.externalOrganizationId,
          patientId: anabox.externalPatientId,
          patientName: anabox.externalPatientName,
          ...(anabox.externalDeviceId ? { deviceId: anabox.externalDeviceId } : {}),
          ...(anabox.externalDeviceName ? { deviceName: anabox.externalDeviceName } : {}),
          connectedAt: anabox.connectedAt ? new Date(anabox.connectedAt).toISOString() : null,
        }
      : {}),
  };
};

export const getAnaboxStatus = async (patient: string) => statusFor(await appsService.getAnaboxConnection(patient));

export const connectAnabox = async ({
  patient,
  organization,
  apiKey,
  externalOrganizationId,
  externalUserId,
}: {
  patient: string;
  organization: string;
  apiKey: string;
  externalOrganizationId?: string;
  externalUserId?: string;
}) => {
  const discovery = await discoverAnabox(apiKey);
  if (!externalOrganizationId && !externalUserId) {
    return { connected: false as const, organizations: discovery.organizations, users: discovery.users };
  }

  const selectedOrganization = discovery.organizations.find(
    ({ organizationId }) => organizationId === externalOrganizationId,
  );
  const selectedUser = discovery.users.find(
    ({ organizationId, userId }) => organizationId === externalOrganizationId && userId === externalUserId,
  );
  if (!selectedOrganization) throw new ApiError(httpStatus.BAD_REQUEST, 'Selected ANABOX smart organization is invalid');
  if (!selectedUser) throw new ApiError(httpStatus.BAD_REQUEST, 'Selected ANABOX smart user is invalid');

  const encrypted = encryptAnaboxApiKey(apiKey);
  const entry = await appsService.saveAnaboxConnection({
    patient,
    organization,
    connection: {
      externalOrganizationId: selectedOrganization.organizationId,
      externalOrganizationName: selectedOrganization.organizationName,
      externalPatientId: selectedUser.userId,
      externalPatientName: selectedUser.userName,
      accountEmail: discovery.account.email,
      ...encrypted,
      connectedAt: new Date(),
    },
  });

  return statusFor(entry);
};

const medicationName = (entry: any): string =>
  entry?.medicationData?.Kurzname || entry?.localMedicationData?.meta?.name || entry?.name || 'Einnahme';

const normalizedEntry = (entry: any) => ({
  id: String(entry.id || entry._id),
  name: medicationName(entry),
  amount: typeof entry.amount === 'number' ? entry.amount : 1,
  unit: typeof entry.unit === 'string' ? entry.unit : null,
  date: entry.date ? new Date(entry.date).toISOString() : null,
  timeCategory: typeof entry.timeCategory === 'string' ? entry.timeCategory : 'notSet',
  emptyStomach: entry.emptyStomach === true,
  instruction: typeof entry.instruction === 'string' ? entry.instruction : null,
  reason: typeof entry.reason === 'string' ? entry.reason : null,
  manufacturer: entry?.medicationData?.manufacturer?.Firmenname || entry?.localMedicationData?.meta?.manufacturer || null,
  recurrence: entry.rrule || null,
});

export const getMedicationPlan = async (patient: string) => {
  const entry: any = await appsService.getAnaboxConnection(patient);
  if (!entry?.anabox?.apiKeyCiphertext || !entry.anabox.externalPatientId) {
    throw new ApiError(httpStatus.NOT_FOUND, 'No ANABOX smart is connected');
  }

  let apiKey: string;
  try {
    apiKey = decryptAnaboxApiKey(entry.anabox as EncryptedAnaboxApiKey);
  } catch {
    throw new ApiError(httpStatus.SERVICE_UNAVAILABLE, 'ANABOX smart connection cannot be decrypted');
  }

  const response = await memoRequest<Paginated<any>>('calendars', apiKey, {
    patient: entry.anabox.externalPatientId,
    limit: '10000',
    sortBy: 'date:asc',
  });
  const allEntries = results(response);
  const plannedEntries = allEntries.filter((calendarEntry) => calendarEntry.bake !== true && calendarEntry.baked !== true);
  const source = plannedEntries.length ? plannedEntries : allEntries;
  const entries = source.map(normalizedEntry).sort((left, right) => (left.date || '').localeCompare(right.date || ''));

  return { connection: statusFor(entry), entries };
};

export const disconnectAnabox = async (patient: string) => {
  await appsService.deleteAnaboxConnection(patient);
};

// Keep polling the actual Memo intake fields, including baked occurrences.
export const getIntakeSchedule = async (patient: string, now = new Date()) => {
  const connection: any = await appsService.getAnaboxConnection(patient);
  const anabox = connection?.anabox;
  if (!anabox?.apiKeyCiphertext || !anabox.externalPatientId) return { connected: false, entries: [] };
  let apiKey: string;
  try { apiKey = decryptAnaboxApiKey(anabox as EncryptedAnaboxApiKey); }
  catch { throw new ApiError(httpStatus.SERVICE_UNAVAILABLE, 'ANABOX connection cannot be decrypted'); }
  const raw: any[] = [];
  for (let page = 1; page <= 100; page++) {
    const response = await memoRequest<Paginated<any> & { totalPages?: number }>('calendars', apiKey, {
      patient: anabox.externalPatientId, limit: '500', page: String(page), sortBy: 'date:asc',
    });
    const batch = results(response);
    raw.push(...batch);
    if (Array.isArray(response) || (response.totalPages ? page >= response.totalPages : batch.length < 500)) break;
    if (page === 100) throw new ApiError(httpStatus.BAD_GATEWAY, 'Memo calendar pagination exceeded');
  }
  const from = new Date(now.getTime() - 24 * 60 * 60_000);
  const to = new Date(now.getTime() + 24 * 60 * 60_000);
  const sourceById = new Map(raw.map(e => [String(e.id || e._id), e]));
  const occurrences = calendarFuturePoints({ events: raw.filter(e => e.date), from, to });
  const withoutTrigger = connection.intakeDetection?.withoutAnaboxTrigger === true &&
    connection.intakeDetection?.triggerSource !== 'puck';
  const loadRemovalEvents = async () => {
    const deviceResponse = await memoRequest<Paginated<MemoDevice>>('devices', apiKey, {
      patient: anabox.externalPatientId, limit: '100',
    });
    const devices = results(deviceResponse).filter(device => device.kind === 'anabox-smart');
    const device = anabox.externalDeviceId
      ? devices.find(entry => identifier(entry) === anabox.externalDeviceId)
      : devices.length === 1 ? devices[0] : null;
    const deviceId = identifier(device);
    if (!device || !deviceId) throw new ApiError(httpStatus.BAD_GATEWAY, 'ANABOX device assignment is missing or ambiguous');
    // A single stream accepts CaseTrigger/CaseStatus=0 OR alarm.off. Missing
    // one event type must not veto a removal from the other type.
    const eventResponse = await memoRequest<MemoDeviceEvents | null>(`devices/events/${encodeURIComponent(deviceId)}`, apiKey, {
      DateStart: from.toISOString(), DateEnd: now.toISOString(),
    });
    // After 24 hours of silence Memo can return just the device. Keep the
    // calendar available without claiming the event history was retrieved.
    if (eventResponse?.device?.kind === 'anabox-smart' && identifier(eventResponse.device) === deviceId &&
        Object.keys(eventResponse).length === 1) return null;
    if (eventResponse?.success === false || !Array.isArray(eventResponse?.message))
      throw new ApiError(httpStatus.BAD_GATEWAY, 'ANABOX event query returned no valid event list');
    return { device, events: eventResponse.message };
  };
  const [user, removalData] = await Promise.all([
    memoRequest<any>(`users/${encodeURIComponent(anabox.externalPatientId)}`, apiKey),
    // The bypass must work even when device assignment or the event API fails.
    withoutTrigger ? Promise.resolve(null) : loadRemovalEvents(),
  ]);
  let timeZone = typeof user?.timezone === 'string' ? user.timezone.trim() : '';
  try {
    if (!timeZone) throw new Error('Missing timezone');
    new Intl.DateTimeFormat('de-DE', { timeZone });
  } catch {
    timeZone = 'Europe/Berlin';
  }
  let removals: Map<string, string>;
  try {
    removals = removalData
      ? matchAnaboxRemovals(occurrences, removalData.device, timeZone, removalData.events, now, connection.intakeDetection?.timeoutMinutes || 60)
      : new Map();
  } catch {
    throw new ApiError(httpStatus.BAD_GATEWAY, 'ANABOX tray layout or timezone cannot be resolved safely');
  }
  const grouped = new Map<string, { key: string; scheduledAt: string; names: string[]; calendarIds: string[]; cupRemovedAt: string | null }>();
  for (const occurrence of occurrences) {
    const scheduledAt = new Date(occurrence.date).toISOString();
    const key = intakeOccurrenceKey(anabox.externalPatientId, scheduledAt);
    const group = grouped.get(key) || { key, scheduledAt, names: [], calendarIds: [], cupRemovedAt: removals.get(scheduledAt) || null };
    const name = medicationName(occurrence);
    if (!group.names.includes(name)) group.names.push(name);
    const id = String(occurrence.id || occurrence._id || occurrence.originalId || '');
    if (id && !group.calendarIds.includes(id)) group.calendarIds.push(id);
    // intake.time is the Memo-confirmed cup removal, never inferred from an alarm/button event.
    const sourceEntry = sourceById.get(String(occurrence.id || occurrence._id));
    const expandedTemplate = sourceEntry?.bake === false && sourceEntry.rrule?.freq &&
      new Date(sourceEntry.date).toISOString() !== scheduledAt;
    const removed = withoutTrigger || expandedTemplate ? null : occurrence.intake?.time;
    if (removed && Number.isFinite(Date.parse(removed)) && !group.cupRemovedAt) group.cupRemovedAt = new Date(removed).toISOString();
    grouped.set(key, group);
  }
  // Send plan definitions separately from the limited observation window.
  // Baked copies must not duplicate their recurring plan entry.
  const plannedEntries = raw.filter(entry => entry.bake !== true && entry.baked !== true);
  const planIds = new Set(plannedEntries.map(entry => String(entry.id || entry._id)));
  const medicationPlan = raw.filter(entry =>
    (entry.bake !== true && entry.baked !== true) || !planIds.has(String(entry.originalId))
  ).map(entry => {
    const { name, amount, unit, date, timeCategory, emptyStomach, instruction, recurrence } = normalizedEntry(entry);
    return { name, amount, unit, date, timeCategory, emptyStomach, instruction, recurrence };
  });
  return {
    connected: true, timeZone, medicationPlan,
    ...(!withoutTrigger && { anaboxEventsAvailable: removalData !== null }),
    entries: [...grouped.values()].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
  };
};
