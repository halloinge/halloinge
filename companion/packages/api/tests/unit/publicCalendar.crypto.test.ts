import { afterEach, describe, expect, it } from 'vitest';
import { decryptPublicCalendarUrl, encryptPublicCalendarUrl } from '../../src/apps/publicCalendar.crypto.js';

describe('public calendar URL encryption', () => {
  const previousKey = process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY;

  afterEach(() => {
    if (previousKey === undefined) delete process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY;
    else process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY = previousKey;
  });

  it('encrypts the write-only URL and binds it to the patient with authenticated encryption', () => {
    process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY = 'test-public-calendar-encryption-key-32-bytes';
    const patient = '65a63cfdc48687aa35b8a980';
    const url = 'https://calendar.example.org/private-token/feed.ics';
    const encrypted = encryptPublicCalendarUrl(url, patient);

    expect(JSON.stringify(encrypted)).not.toContain(url);
    expect(decryptPublicCalendarUrl(encrypted, patient)).toBe(url);
    expect(() => decryptPublicCalendarUrl(encrypted, '65a63cfdc48687aa35b8a981')).toThrow();
  });

  it('canonicalizes ObjectId casing in authenticated additional data', () => {
    process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY = 'test-public-calendar-encryption-key-32-bytes';
    const encrypted = encryptPublicCalendarUrl(
      'https://calendar.example.org/feed.ics?token=secret',
      '65A63CFDC48687AA35B8A980'
    );
    expect(decryptPublicCalendarUrl(encrypted, '65a63cfdc48687aa35b8a980')).toContain('token=secret');
  });
});
