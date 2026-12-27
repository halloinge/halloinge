import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { appsModel, lookup, request } = vi.hoisted(() => ({
  appsModel: {
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateOne: vi.fn(),
  },
  lookup: vi.fn(),
  request: vi.fn(),
}));

vi.mock('../../src/apps/apps.model.js', () => ({ default: appsModel }));
vi.mock('node:dns/promises', () => ({ lookup }));
vi.mock('node:https', () => ({ request }));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class ApiError extends Error {
    statusCode: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
}));

import { connectPublicFeed, disconnectPublicFeed } from '../../src/apps/publicCalendar.service.js';

describe('public calendar revision races', () => {
  const patient = '65a63cfdc48687aa35b8a980';
  const organization = '65a63cfdc48687aa35b8a97f';
  let releaseDownload: (() => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY = 'test-public-calendar-encryption-key-32-bytes';
    appsModel.findOne.mockImplementation(() => ({ select: vi.fn().mockResolvedValue(null) }));
    appsModel.findOneAndUpdate
      .mockResolvedValueOnce({ calendar: { publicFeed: { revision: 'claimed' } } })
      .mockResolvedValueOnce(null);
    appsModel.updateOne.mockResolvedValue({ matchedCount: 1 });
    lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    request.mockImplementation((_options: any, onResponse: (response: any) => void) => {
      const client: any = new EventEmitter();
      client.setTimeout = vi.fn();
      client.destroy = vi.fn((error?: Error) => error && client.emit('error', error));
      client.end = () => {
        releaseDownload = () => {
          const response: any = new EventEmitter();
          response.statusCode = 200;
          response.headers = { 'content-type': 'text/calendar' };
          response.resume = vi.fn();
          response.destroy = vi.fn();
          onResponse(response);
          queueMicrotask(() => {
            response.emit(
              'data',
              Buffer.from(
                'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:race\r\nDTSTART:20260820T100000Z\r\nSUMMARY:Race\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'
              )
            );
            response.emit('end');
          });
        };
      };
      return client;
    });
  });

  afterEach(() => {
    delete process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY;
  });

  it('does not resurrect a feed when disconnect wins while connect is downloading', async () => {
    const connecting = connectPublicFeed({
      patient,
      organization,
      url: 'https://calendar.example.org/feed.ics?token=secret',
      expectedRevision: null,
      timezone: 'Europe/Berlin',
    });

    await vi.waitFor(() => expect(appsModel.findOneAndUpdate).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(releaseDownload).toBeTypeOf('function'));
    const claimedRevision = appsModel.findOneAndUpdate.mock.calls[0][1].$set['calendar.publicFeed.revision'];
    await disconnectPublicFeed(patient, claimedRevision);
    const tombstoneRevision = 'db278bae-53e3-43c1-81b7-b7a217f06c0e';
    appsModel.findOne.mockReturnValueOnce({ calendar: { publicFeedTombstoneRevision: tombstoneRevision } });
    releaseDownload?.();

    await expect(connecting).resolves.toMatchObject({
      configured: false,
      revision: tombstoneRevision,
      status: 'disabled',
    });
    expect(appsModel.findOneAndUpdate.mock.calls[1][0]).toMatchObject({
      patient,
      'calendar.publicFeed.revision': claimedRevision,
    });
    expect(appsModel.updateOne).toHaveBeenCalledWith(
      { patient, 'calendar.publicFeed.revision': claimedRevision },
      expect.objectContaining({ $unset: { 'calendar.publicFeed': 1 } })
    );
  });
});
