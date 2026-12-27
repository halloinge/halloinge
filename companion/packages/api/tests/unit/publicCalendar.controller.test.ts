import { beforeEach, describe, expect, it, vi } from 'vitest';

const { appsService, publicCalendarService, broadcastSettingsChanged } = vi.hoisted(() => ({
  appsService: { getByPatient: vi.fn() },
  publicCalendarService: {
    getPublicFeedStatus: vi.fn(),
    connectPublicFeed: vi.fn(),
    refreshPublicFeed: vi.fn(),
    disconnectPublicFeed: vi.fn(),
  },
  broadcastSettingsChanged: vi.fn(),
}));

vi.mock('../../src/apps/apps.service.js', () => appsService);
vi.mock('../../src/apps/publicCalendar.service.js', () => publicCalendarService);
vi.mock('../../src/apps/apps.controller.js', () => ({ deviceSettingsFor: vi.fn(() => ({ calendar: { entries: [] } })) }));
vi.mock('../../src/routes/v1/companionSync.ws.js', () => ({ broadcastSettingsChanged }));
vi.mock('@internetderdinge/api', () => ({ catchAsync: (handler: unknown) => handler }));

import * as controller from '../../src/apps/publicCalendar.controller.js';

const patientId = '65a63cfdc48687aa35b8a980';
const organization = '65a63cfdc48687aa35b8a97f';
const status = {
  configured: true,
  revision: '550e8400-e29b-41d4-a716-446655440001',
  host: 'calendar.example.org',
  filterKey: 'patient-a',
  status: 'ok',
  eventCount: 2,
  lastSyncedAt: '2026-08-15T12:00:00.000Z',
};

const response = () => {
  const res: any = {
    locals: { appsPatient: { organization, timezone: 'Europe/Berlin' } },
    set: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    status: vi.fn().mockReturnThis(),
    end: vi.fn(),
  };
  return res;
};

describe('public calendar controller', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    publicCalendarService.getPublicFeedStatus.mockResolvedValue(status);
    publicCalendarService.connectPublicFeed.mockResolvedValue(status);
    publicCalendarService.refreshPublicFeed.mockResolvedValue(status);
    publicCalendarService.disconnectPublicFeed.mockResolvedValue(undefined);
    appsService.getByPatient.mockResolvedValue({ patient: patientId, organization });
  });

  it('returns only redacted status with private no-store caching', async () => {
    const res = response();
    await (controller.getStatus as any)({ params: { patientId } }, res);

    expect(res.set).toHaveBeenCalledWith('cache-control', 'private, no-store');
    expect(res.send).toHaveBeenCalledWith(status);
    expect(JSON.stringify(res.send.mock.calls[0][0])).not.toMatch(/url|cipher|authTag|secret/i);
  });

  it('passes the write-only URL and patient timezone only to the connection service', async () => {
    const res = response();
    const url = 'https://calendar.example.org/feed.ics?token=write-only';
    await (controller.connect as any)({ params: { patientId }, body: { organization, url, filterKey: 'patient-a' } }, res);

    expect(publicCalendarService.connectPublicFeed).toHaveBeenCalledWith({
      patient: patientId,
      organization,
      url,
      filterKey: 'patient-a',
      timezone: 'Europe/Berlin',
      expectedRevision: undefined,
    });
    expect(JSON.stringify(res.send.mock.calls[0][0])).not.toContain(url);
    expect(broadcastSettingsChanged).toHaveBeenCalledWith(
      expect.objectContaining({ patientId, desiredState: { calendar: { entries: [] } } })
    );
  });

  it('uses private no-store responses for refresh and disconnect too', async () => {
    const refreshResponse = response();
    await (controller.refresh as any)({ params: { patientId } }, refreshResponse);
    expect(refreshResponse.set).toHaveBeenCalledWith('cache-control', 'private, no-store');

    const disconnectResponse = response();
    const expectedRevision = status.revision;
    await (controller.disconnect as any)({ params: { patientId }, body: { expectedRevision } }, disconnectResponse);
    expect(publicCalendarService.disconnectPublicFeed).toHaveBeenCalledWith(patientId, expectedRevision);
    expect(disconnectResponse.set).toHaveBeenCalledWith('cache-control', 'private, no-store');
    expect(disconnectResponse.status).toHaveBeenCalledWith(204);
  });
});
