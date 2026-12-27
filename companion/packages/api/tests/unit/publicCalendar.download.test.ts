import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { lookup, request } = vi.hoisted(() => ({
  lookup: vi.fn(),
  request: vi.fn(),
}));

vi.mock('node:dns/promises', () => ({ lookup }));
vi.mock('node:https', () => ({ request }));
vi.mock('../../src/apps/apps.model.js', () => ({ default: {} }));
vi.mock('@internetderdinge/api', () => ({
  ApiError: class ApiError extends Error {},
}));

import { downloadPublicCalendar } from '../../src/apps/publicCalendar.service.js';

describe('public calendar downloader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    request.mockImplementation((options: any, onResponse: (response: any) => void) => {
      const client: any = new EventEmitter();
      client.setTimeout = vi.fn();
      client.destroy = vi.fn((error?: Error) => error && client.emit('error', error));
      client.end = vi.fn(() => {
        const response: any = new EventEmitter();
        response.statusCode = 200;
        response.headers = { 'content-type': 'text/calendar; charset=utf-8' };
        response.resume = vi.fn();
        response.destroy = vi.fn();
        onResponse(response);
        queueMicrotask(() => {
          response.emit('data', Buffer.from('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'));
          response.emit('end');
        });
      });
      return client;
    });
  });

  it('pins the validated IPv4 result without Node auto-family lookup errors', async () => {
    await expect(downloadPublicCalendar('https://calendar.example.org/feed.ics')).resolves.toContain('BEGIN:VCALENDAR');
    const options = request.mock.calls[0][0];
    expect(options).toMatchObject({ family: 4, autoSelectFamily: false, hostname: 'calendar.example.org' });
    const callback = vi.fn();
    options.lookup('calendar.example.org', { family: 4 }, callback);
    expect(callback).toHaveBeenCalledWith(null, '93.184.216.34', 4);
  });

  it('accepts public calendar responses up to the larger bounded feed size', async () => {
    const source = Buffer.alloc(1300 * 1024, 'A');
    request.mockImplementationOnce((options: any, onResponse: (response: any) => void) => {
      const client: any = new EventEmitter();
      client.setTimeout = vi.fn();
      client.destroy = vi.fn((error?: Error) => error && client.emit('error', error));
      client.end = () => {
        const response: any = new EventEmitter();
        response.statusCode = 200;
        response.headers = {
          'content-type': 'text/calendar; charset=utf-8',
          'content-length': String(source.length),
        };
        response.resume = vi.fn();
        response.destroy = vi.fn();
        onResponse(response);
        queueMicrotask(() => {
          response.emit('data', source);
          response.emit('end');
        });
      };
      return client;
    });

    await expect(downloadPublicCalendar('https://calendar.example.org/feed.ics')).resolves.toHaveLength(source.length);
  });

  it('still rejects calendar responses larger than 2 MiB', async () => {
    request.mockImplementationOnce((options: any, onResponse: (response: any) => void) => {
      const client: any = new EventEmitter();
      client.setTimeout = vi.fn();
      client.destroy = vi.fn((error?: Error) => error && client.emit('error', error));
      client.end = () => {
        const response: any = new EventEmitter();
        response.statusCode = 200;
        response.headers = {
          'content-type': 'text/calendar; charset=utf-8',
          'content-length': String(2 * 1024 * 1024 + 1),
        };
        response.resume = vi.fn();
        response.destroy = vi.fn();
        onResponse(response);
      };
      return client;
    });

    await expect(downloadPublicCalendar('https://calendar.example.org/feed.ics')).rejects.toThrow();
  });

  it('rejects an unexpected response content type', async () => {
    request.mockImplementationOnce((options: any, onResponse: (response: any) => void) => {
      const client: any = new EventEmitter();
      client.setTimeout = vi.fn();
      client.destroy = vi.fn((error?: Error) => error && client.emit('error', error));
      client.end = () => {
        const response: any = new EventEmitter();
        response.statusCode = 200;
        response.headers = { 'content-type': 'application/json' };
        response.resume = vi.fn();
        onResponse(response);
      };
      return client;
    });
    await expect(downloadPublicCalendar('https://calendar.example.org/feed.ics')).rejects.toThrow();
  });
});
