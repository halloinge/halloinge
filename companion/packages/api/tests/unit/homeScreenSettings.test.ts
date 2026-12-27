import { describe, expect, it } from 'vitest';
import { configuredHomeScreen } from '../../src/apps/homeScreenSettings.js';

describe('home screen photo presentations', () => {
  it('normalizes an active presentation and keeps the selected order', () => {
    expect(
      configuredHomeScreen(
        {
          photoPresentation: {
            photoIds: ['65A63CFDC48687AA35B8A981', '65a63cfdc48687aa35b8a980'],
            startedAt: new Date('2026-08-31T12:00:00.000Z'),
            expiresAt: new Date('2026-08-31T14:00:00.000Z'),
          },
        },
        new Date('2026-08-31T13:00:00.000Z')
      ).photoPresentation
    ).toEqual({
      photoIds: ['65a63cfdc48687aa35b8a981', '65a63cfdc48687aa35b8a980'],
      textIds: [],
      startedAt: '2026-08-31T12:00:00.000Z',
      expiresAt: '2026-08-31T14:00:00.000Z',
    });
  });

  it('allows a presentation made entirely from text cards', () => {
    expect(
      configuredHomeScreen(
        {
          photoPresentation: {
            photoIds: [],
            textIds: ['65A63CFDC48687AA35B8A982'],
            startedAt: '2026-08-31T12:00:00.000Z',
            expiresAt: '2026-08-31T14:00:00.000Z',
          },
        },
        new Date('2026-08-31T13:00:00.000Z')
      ).photoPresentation
    ).toEqual({
      photoIds: [],
      textIds: ['65a63cfdc48687aa35b8a982'],
      startedAt: '2026-08-31T12:00:00.000Z',
      expiresAt: '2026-08-31T14:00:00.000Z',
    });
  });

  it('drops expired or malformed presentations', () => {
    expect(
      configuredHomeScreen(
        {
          photoPresentation: {
            photoIds: ['65a63cfdc48687aa35b8a980'],
            startedAt: '2026-08-31T12:00:00.000Z',
            expiresAt: '2026-08-31T14:00:00.000Z',
          },
        },
        new Date('2026-08-31T14:00:00.000Z')
      ).photoPresentation
    ).toBeNull();
    expect(
      configuredHomeScreen(
        {
          photoPresentation: {
            photoIds: ['not-a-photo'],
            startedAt: '2026-08-31T12:00:00.000Z',
            expiresAt: '2026-08-31T14:00:00.000Z',
          },
        },
        new Date('2026-08-31T13:00:00.000Z')
      ).photoPresentation
    ).toBeNull();
  });
});


describe('persistent home screen album selection', () => {
  it('normalizes media and text references without an expiry', () => {
    for (const kind of ['media', 'text']) {
      expect(configuredHomeScreen({ albumItem: { kind, id: '65A63CFDC48687AA35B8A982' } }).albumItem)
        .toEqual({ kind, id: '65a63cfdc48687aa35b8a982' });
    }
  });
  it('ignores missing and invalid references', () => {
    for (const albumItem of [null, undefined, { kind: 'url', id: '65a63cfdc48687aa35b8a982' }, { kind: 'media', id: '../photo' }]) {
      expect(configuredHomeScreen({ albumItem }).albumItem).toBeNull();
    }
  });
});
