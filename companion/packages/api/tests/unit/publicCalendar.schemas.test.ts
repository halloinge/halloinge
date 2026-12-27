import { describe, expect, it } from 'vitest';
import {
  connectPublicFeedSchema,
  disconnectPublicFeedSchema,
  publicFeedStatusSchema,
} from '../../src/apps/publicCalendar.schemas.js';

const patientId = '65a63cfdc48687aa35b8a980';
const organization = '65a63cfdc48687aa35b8a97f';
const revision = '550e8400-e29b-41d4-a716-446655440001';

describe('public calendar route schemas', () => {
  it('accepts a write-only HTTPS feed and an opaque expected revision', () => {
    expect(
      connectPublicFeedSchema.body.parse({
        organization,
        url: 'https://calendar.example.org/feed.ics?token=secret',
        filterKey: 'Patient-A_1',
        expectedRevision: revision,
      })
    ).toMatchObject({ expectedRevision: revision, filterKey: 'Patient-A_1' });
  });

  it('rejects unsafe URLs and non-token filter keys', () => {
    for (const body of [
      { organization, url: 'http://calendar.example.org/feed.ics' },
      { organization, url: 'https://127.0.0.1/feed.ics' },
      { organization, url: 'https://user:secret@calendar.example.org/feed.ics' },
      { organization, url: 'https://calendar.example.org/feed.ics', filterKey: 'Patient A' },
    ]) {
      expect(connectPublicFeedSchema.body.safeParse(body).success).toBe(false);
    }
  });

  it('requires the current revision to disconnect', () => {
    expect(disconnectPublicFeedSchema.params.parse({ patientId })).toEqual({ patientId });
    expect(disconnectPublicFeedSchema.body.safeParse({}).success).toBe(false);
    expect(disconnectPublicFeedSchema.body.parse({ expectedRevision: revision })).toEqual({ expectedRevision: revision });
  });

  it('has a redacted status contract with no URL field', () => {
    const parsed = publicFeedStatusSchema.parse({
      configured: true,
      revision,
      host: 'calendar.example.org',
      filterKey: 'Patient-A',
      status: 'ok',
      eventCount: 3,
      lastSyncedAt: '2026-08-15T12:00:00.000Z',
    });
    expect(parsed).not.toHaveProperty('url');
  });
});
