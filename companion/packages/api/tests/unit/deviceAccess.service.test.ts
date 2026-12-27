import { beforeEach, describe, expect, it, vi } from 'vitest';

const { calendarModel, devicesService, usersService, countExec, findExec, updateExec, calendarQuery } = vi.hoisted(() => {
  const countExec = vi.fn();
  const findExec = vi.fn();
  const updateExec = vi.fn();
  const calendarQuery = {
    sort: vi.fn(),
    skip: vi.fn(),
    limit: vi.fn(),
    populate: vi.fn(),
    exec: findExec,
  };
  calendarQuery.sort.mockReturnValue(calendarQuery);
  calendarQuery.skip.mockReturnValue(calendarQuery);
  calendarQuery.limit.mockReturnValue(calendarQuery);
  calendarQuery.populate.mockReturnValue(calendarQuery);
  return {
    countExec,
    findExec,
    updateExec,
    calendarQuery,
    calendarModel: {
      countDocuments: vi.fn(() => ({ exec: countExec })),
      find: vi.fn(() => calendarQuery),
      findOneAndUpdate: vi.fn(() => ({ exec: updateExec })),
    },
    devicesService: {
      queryDevicesByUser: vi.fn(),
      getById: vi.fn(),
    },
    usersService: {
      getById: vi.fn(),
    },
  };
});

vi.mock('../../src/devices/deviceCalendar.model.js', () => ({ default: calendarModel }));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class ApiError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
  devicesService,
  usersService,
}));

import * as service from '../../src/devices/deviceAccess.service.js';

const scope = {
  patient: '65a63cfdc48687aa35b8a980',
  organization: '65a63cfdc48687aa35b8a97f',
};

describe('paired device access service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calendarQuery.sort.mockReturnValue(calendarQuery);
    calendarQuery.skip.mockReturnValue(calendarQuery);
    calendarQuery.limit.mockReturnValue(calendarQuery);
    calendarQuery.populate.mockReturnValue(calendarQuery);
    usersService.getById.mockResolvedValue({ organization: scope.organization });
  });

  it('forces both patient and organization filters when listing devices', async () => {
    devicesService.queryDevicesByUser.mockResolvedValue({
      results: [
        {
          id: '65a63cfdc48687aa35b8a97e',
          kind: 'anabox-smart',
          patient: scope.patient,
          organization: scope.organization,
          payment: { customer: 'must-not-be-exposed' },
          patientData: {
            id: scope.patient,
            meta: { firstName: 'Erika', lastName: 'Musterfrau', privateNote: 'must-not-be-exposed' },
          },
        },
      ],
    });

    const result = await service.listRelatedDevices(scope);

    expect(devicesService.queryDevicesByUser).toHaveBeenCalledWith(
      { patient: scope.patient, organization: scope.organization },
      { limit: 1000, populate: 'patientData' }
    );
    expect(result.results[0]).toMatchObject({
      id: '65a63cfdc48687aa35b8a97e',
      kind: 'anabox-smart',
      patientData: { meta: { firstName: 'Erika', lastName: 'Musterfrau' } },
    });
    expect(result.results[0]).not.toHaveProperty('payment');
    expect(result.results[0].patientData.meta).not.toHaveProperty('privateNote');
  });

  it('accepts only a target device in the same patient and organization', async () => {
    devicesService.getById.mockResolvedValue({
      id: '65a63cfdc48687aa35b8a97e',
      patient: scope.patient,
      organization: scope.organization,
    });
    await expect(service.getRelatedDevice(scope, '65a63cfdc48687aa35b8a97e')).resolves.toBeTruthy();

    devicesService.getById.mockResolvedValue({
      id: '65a63cfdc48687aa35b8a97e',
      patient: '65a63cfdc48687aa35b8a981',
      organization: scope.organization,
    });
    await expect(service.getRelatedDevice(scope, '65a63cfdc48687aa35b8a97e')).resolves.toBeNull();

    devicesService.getById.mockResolvedValue({
      id: '65a63cfdc48687aa35b8a97e',
      patient: scope.patient,
      organization: '65a63cfdc48687aa35b8a983',
    });
    await expect(service.getRelatedDevice(scope, '65a63cfdc48687aa35b8a97e')).resolves.toBeNull();
  });

  it('forces both scope fields when reading calendars', async () => {
    countExec.mockResolvedValue(1);
    findExec.mockResolvedValue([{ _id: '65a63cfdc48687aa35b8a982', patient: scope.patient }]);

    const result = await service.listRelatedCalendars(scope, { limit: '500', sortBy: 'date:desc' });

    expect(calendarModel.countDocuments).toHaveBeenCalledWith({ patient: scope.patient });
    expect(calendarModel.find).toHaveBeenCalledWith({ patient: scope.patient });
    expect(calendarQuery.sort).toHaveBeenCalledWith({ date: -1 });
    expect(result.results[0]).toMatchObject({ id: '65a63cfdc48687aa35b8a982', patient: scope.patient });
  });

  it('rejects calendar access when the patient no longer belongs to the paired organization', async () => {
    usersService.getById.mockResolvedValue({ organization: '65a63cfdc48687aa35b8a983' });

    await expect(service.listRelatedCalendars(scope, {})).rejects.toMatchObject({ statusCode: 403 });

    expect(calendarModel.find).not.toHaveBeenCalled();
  });

  it('updates a calendar only when its id and organization-verified patient match', async () => {
    updateExec.mockResolvedValue({ _id: '65a63cfdc48687aa35b8a982', instruction: 'Take now' });

    await service.updateRelatedCalendar(scope, '65a63cfdc48687aa35b8a982', { instruction: 'Take now' });

    expect(calendarModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: '65a63cfdc48687aa35b8a982',
        patient: scope.patient,
      },
      { $set: { instruction: 'Take now' } },
      { new: true }
    );
  });
});
