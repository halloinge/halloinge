import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getById: vi.fn(),
  getUserByOwner: vi.fn(),
  isAdmin: vi.fn(),
}));

vi.mock('@internetderdinge/api', () => ({
  ApiError: class ApiError extends Error {
    statusCode: number;

    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
  isAdmin: mocks.isAdmin,
  usersService: {
    getById: mocks.getById,
    getUserByOwner: mocks.getUserByOwner,
  },
}));

import { validateAppsPatient } from '../../src/apps/apps.middleware.js';

const organizationId = '65a63cfdc48687aa35b8a97e';
const ownPatientId = '6767d9f20ccade51599aaaa3';
const otherPatientId = '6767d9f20ccade51599aaaa4';

function requestFor(patientId: string, organization?: string) {
  const req = {
    params: { patientId },
    body: organization ? { organization } : {},
    auth: { sub: 'auth0|owner' },
  } as any;
  const res = { req, locals: {} } as any;
  const next = vi.fn();
  return { req, res, next };
}

describe('validateAppsPatient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAdmin.mockReturnValue(false);
  });

  it('allows an onlyself user to access its own patient record', async () => {
    const patient = { id: ownPatientId, organization: organizationId };
    mocks.getById.mockResolvedValue(patient);
    mocks.getUserByOwner.mockResolvedValue({ id: ownPatientId, role: 'onlyself' });
    const { req, res, next } = requestFor(ownPatientId);

    await validateAppsPatient(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(res.locals.appsPatient).toBe(patient);
  });

  it('rejects an onlyself user accessing another patient in the same organization', async () => {
    mocks.getById.mockResolvedValue({ id: otherPatientId, organization: organizationId });
    mocks.getUserByOwner.mockResolvedValue({ id: ownPatientId, role: 'onlyself' });
    const { req, res, next } = requestFor(otherPatientId);

    await validateAppsPatient(req, res, next);

    const error = next.mock.calls[0]?.[0];
    expect(error).toMatchObject({ statusCode: 403 });
    expect(error?.message).toContain('only access their own patient data');
    expect(res.locals.appsPatient).toBeUndefined();
  });

  it.each(['invited', 'disabled', 'revoked'])('denies a %s membership', async status => {
    mocks.getById.mockResolvedValue({ id: ownPatientId, organization: organizationId });
    mocks.getUserByOwner.mockResolvedValue({ id: ownPatientId, role: 'user', status });
    const { req, res, next } = requestFor(ownPatientId);
    await validateAppsPatient(req, res, next);
    expect(next.mock.calls[0]?.[0]).toMatchObject({ statusCode: 403 });
    expect(res.locals.appsPatient).toBeUndefined();
  });

  it.each([{ role: 'patient' }, { role: 'onlyself', category: 'patient' }])('restricts %o to its own profile', async member => {
    mocks.getById.mockResolvedValue({ id: otherPatientId, organization: organizationId });
    mocks.getUserByOwner.mockResolvedValue({ id: ownPatientId, ...member });
    const { req, res, next } = requestFor(otherPatientId);
    await validateAppsPatient(req, res, next);
    expect(next.mock.calls[0]?.[0]).toMatchObject({ statusCode: 403 });
    expect(res.locals.appsPatient).toBeUndefined();
  });

  it('preserves organization-wide access for regular users', async () => {
    const patient = { id: otherPatientId, organization: organizationId };
    mocks.getById.mockResolvedValue(patient);
    mocks.getUserByOwner.mockResolvedValue({ id: ownPatientId, role: 'user', category: 'patient' });
    const { req, res, next } = requestFor(otherPatientId, organizationId);

    await validateAppsPatient(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(res.locals.appsPatient).toBe(patient);
  });

  it('preserves admin access without requiring organization membership', async () => {
    const patient = { id: otherPatientId, organization: organizationId };
    mocks.getById.mockResolvedValue(patient);
    mocks.isAdmin.mockReturnValue(true);
    const { req, res, next } = requestFor(otherPatientId);

    await validateAppsPatient(req, res, next);

    expect(mocks.getUserByOwner).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith();
    expect(res.locals.appsPatient).toBe(patient);
  });
});
