import { beforeEach, describe, expect, it, vi } from 'vitest';

const { appsService, dailyRoutineResponsesService } = vi.hoisted(() => ({
  appsService: {
    getByPatient: vi.fn(),
    configuredDailyRoutines: vi.fn((entries: unknown) => entries || []),
  },
  dailyRoutineResponsesService: { record: vi.fn() },
}));

vi.mock('../../src/apps/apps.service.js', () => appsService);
vi.mock('../../src/dailyRoutines/dailyRoutineResponses.service.js', () => dailyRoutineResponsesService);
vi.mock('@internetderdinge/api', () => ({
  catchAsync: (handler: unknown) => handler,
  toJSON: () => undefined,
}));

import { recordCurrentDeviceDailyRoutineResponse } from '../../src/devices/devicePairing.controller.js';

const patient = '65a63cfdc48687aa35b8a980';
const organization = '65a63cfdc48687aa35b8a97f';
const routine = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  kind: 'check_in',
  title: 'Morgen-Check-in',
  prompt: 'Wie geht es Ihnen heute?',
  time: '09:00',
  daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
  enabled: true,
  responseOptions: [{ id: 'good', label: 'Gut' }],
  snoozeMinutes: 15,
};

describe('device daily-routine response controller', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appsService.configuredDailyRoutines.mockImplementation((entries: unknown) => entries || []);
  });

  it('records a device response with the server-side routine labels', async () => {
    appsService.getByPatient.mockResolvedValue({
      organization,
      dailyRoutines: { entries: [routine] },
    });
    dailyRoutineResponsesService.record.mockResolvedValue({});
    const send = vi.fn();
    const status = vi.fn(() => ({ send }));
    const respondedAt = new Date().toISOString();

    await (recordCurrentDeviceDailyRoutineResponse as any)(
      {
        body: {
          routineId: routine.id,
          kind: routine.kind,
          title: 'Veralteter Titel',
          prompt: 'Veralteter Text',
          occurrenceDate: '2026-08-29',
          scheduledTime: '08:30',
          timeZone: 'Europe/Berlin',
          response: { id: 'good', label: 'Veraltete Antwort' },
          respondedAt,
        },
      },
      {
        locals: {
          device: {
            id: '65a63cfdc48687aa35b8a97e',
            patient,
            organization,
          },
        },
        status,
        send,
      }
    );

    expect(dailyRoutineResponsesService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        patient,
        organization,
        routineId: routine.id,
        title: routine.title,
        prompt: routine.prompt,
        scheduledTime: routine.time,
        response: routine.responseOptions[0],
        respondedAt,
      })
    );
    expect(send).toHaveBeenCalledWith({ recorded: true });
    expect(status).not.toHaveBeenCalled();
  });

  it('does not store a response for a patient from another organization', async () => {
    appsService.getByPatient.mockResolvedValue({
      organization: '65a63cfdc48687aa35b8a981',
      dailyRoutines: { entries: [routine] },
    });
    const send = vi.fn();
    const status = vi.fn(() => ({ send }));

    await (recordCurrentDeviceDailyRoutineResponse as any)(
      { body: {} },
      {
        locals: { device: { id: 'device', patient, organization } },
        status,
        send,
      }
    );

    expect(status).toHaveBeenCalledWith(404);
    expect(dailyRoutineResponsesService.record).not.toHaveBeenCalled();
  });
});
