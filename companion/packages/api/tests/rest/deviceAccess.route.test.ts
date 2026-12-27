import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Express } from 'express';

const pairingService = {
  startPairing: vi.fn(),
  claimPairing: vi.fn(),
  exchangePairing: vi.fn(),
  getDeviceByApiKey: vi.fn(),
  revokeDeviceCredential: vi.fn(),
};

const deviceAccessService = {
  listRelatedDevices: vi.fn(),
  getRelatedDevice: vi.fn(),
  listRelatedCalendars: vi.fn(),
  updateRelatedCalendar: vi.fn(),
};

vi.mock('../../src/devices/devicePairing.service.js', () => pairingService);
vi.mock('../../src/devices/deviceAccess.service.js', () => deviceAccessService);
vi.mock('@sentry/node', () => ({ init: vi.fn() }));
vi.mock('@sentry/profiling-node', () => ({ nodeProfilingIntegration: vi.fn(() => ({})) }));

const deviceKey = `avmk_${'c'.repeat(64)}`;
const pairedDeviceId = '65a63cfdc48687aa35b8a97e';
const organizationId = '65a63cfdc48687aa35b8a97f';
const otherOrganizationId = '65a63cfdc48687aa35b8a983';
const patientId = '65a63cfdc48687aa35b8a980';
const otherPatientId = '65a63cfdc48687aa35b8a981';
const calendarId = '65a63cfdc48687aa35b8a982';

describe('paired device scoped access', () => {
  let app: Express;

  beforeAll(async () => {
    app = (await import('../../src/app.js')).default;
  });

  beforeEach(() => {
    vi.clearAllMocks();
    pairingService.getDeviceByApiKey.mockResolvedValue({
      credential: { id: 'credential-id' },
      device: {
        id: pairedDeviceId,
        deviceId: 'avatarmediki-test',
        kind: 'avatarmediki',
        organization: organizationId,
        patient: patientId,
      },
      deviceSettings: {},
    });
  });

  it('lists only devices in the paired patient and organization scope', async () => {
    deviceAccessService.listRelatedDevices.mockResolvedValue({
      results: [{ id: pairedDeviceId }],
      page: 1,
      limit: 1000,
      totalPages: 1,
      totalResults: 1,
    });

    await request(app)
      .get(`/v1/devices?patient=${patientId}`)
      .set('X-Device-Key', deviceKey)
      .expect(200)
      .expect((response) => {
        expect(response.body.results).toEqual([{ id: pairedDeviceId }]);
      });

    expect(deviceAccessService.listRelatedDevices).toHaveBeenCalledWith({
      patient: patientId,
      organization: organizationId,
    });
  });

  it('rejects a device list for a different patient', async () => {
    await request(app).get(`/v1/devices?patient=${otherPatientId}`).set('X-Device-Key', deviceKey).expect(403);

    expect(deviceAccessService.listRelatedDevices).not.toHaveBeenCalled();
  });

  it('rejects a device list for a different organization', async () => {
    await request(app).get(`/v1/devices?organization=${otherOrganizationId}`).set('X-Device-Key', deviceKey).expect(403);

    expect(deviceAccessService.listRelatedDevices).not.toHaveBeenCalled();
  });

  it('lists calendars only in the paired scope', async () => {
    deviceAccessService.listRelatedCalendars.mockResolvedValue({
      results: [{ id: calendarId, patient: patientId }],
      page: 1,
      limit: 500,
      totalPages: 1,
      totalResults: 1,
    });

    await request(app)
      .get(`/v1/calendars?patient=${patientId}&limit=500&sortBy=date:desc`)
      .set('X-Device-Key', deviceKey)
      .expect(200);

    expect(deviceAccessService.listRelatedCalendars).toHaveBeenCalledWith(
      { patient: patientId, organization: organizationId },
      { limit: '500', page: '', sortBy: 'date:desc' }
    );
  });

  it('leaves non-device calendar requests available to caretaker routes', async () => {
    await request(app).get('/v1/calendars?unsupported=caretaker-query').expect(404);

    expect(pairingService.getDeviceByApiKey).not.toHaveBeenCalled();
    expect(deviceAccessService.listRelatedCalendars).not.toHaveBeenCalled();
  });

  it('updates a calendar only in the paired scope', async () => {
    const date = '2026-07-16T12:00:00.000Z';
    deviceAccessService.updateRelatedCalendar.mockResolvedValue({ id: calendarId, date });

    await request(app)
      .post(`/v1/calendars/${calendarId}`)
      .set('X-Device-Key', deviceKey)
      .send({
        patient: patientId,
        date,
        timeCategory: 'afternoon',
        instruction: 'Take now',
        rrule: { freq: 'DAILY', byweekday: [0, 1, 2, 3, 4, 5, 6], exclude: [] },
      })
      .expect(200);

    expect(deviceAccessService.updateRelatedCalendar).toHaveBeenCalledWith(
      { patient: patientId, organization: organizationId },
      calendarId,
      {
        date,
        timeCategory: 'afternoon',
        instruction: 'Take now',
        rrule: { freq: 'DAILY', byweekday: [0, 1, 2, 3, 4, 5, 6], exclude: [] },
      }
    );
  });

  it('rejects a calendar update for a different patient', async () => {
    await request(app)
      .post(`/v1/calendars/${calendarId}`)
      .set('X-Device-Key', deviceKey)
      .send({ patient: otherPatientId, date: '2026-07-16T12:00:00.000Z' })
      .expect(403);

    expect(deviceAccessService.updateRelatedCalendar).not.toHaveBeenCalled();
  });

  it('does not expose an unrelated LED target', async () => {
    deviceAccessService.getRelatedDevice.mockResolvedValue(null);

    await request(app)
      .post(`/v1/devices/ledlight/${pairedDeviceId}`)
      .set('X-Device-Key', deviceKey)
      .send({ led: [[1, 100]], timeout: 30 })
      .expect(404);
  });
});
