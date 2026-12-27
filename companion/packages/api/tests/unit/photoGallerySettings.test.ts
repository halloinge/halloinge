import { describe, expect, it } from 'vitest';
import {
  configuredPhotoGallery,
  DEFAULT_PHOTO_GALLERY_SETTINGS,
  quietHoursSchema,
} from '../../src/apps/photoGallerySettings.js';

describe('photo gallery settings', () => {
  it('accepts distinct albums and opt-in reviews, ignoring duplicate IDs and invalid times', () => {
    const album = { id: '00000000-0000-4000-8000-000000000001', title: 'Reise', autoPlay: true, photoIds: ['a'.repeat(24)] };
    const review = { time: '18:30', minutes: 10, photos: true, greetings: false, calendar: false };
    const settings = { albums: [album], review };
    expect(configuredPhotoGallery(settings)).toMatchObject(settings);
    expect(configuredPhotoGallery({ albums: [album, album] }).albums).toBeUndefined();
    expect(configuredPhotoGallery({ albums: [{ ...album, photoIds: ['a'.repeat(24), 'a'.repeat(24)] }] }).albums).toBeUndefined();
    for (const change of [{ minutes: 0 }, { minutes: 61 }, { time: '24:00' }, { photos: false }]) {
      expect(configuredPhotoGallery({ review: { ...review, ...change } }).review).toBeUndefined();
    }
  });

  it('preserves independent overnight schedules and discards invalid hours', () => {
    const quietHours = { weekdays: { start: '22:30', end: '06:00' }, weekend: null, showClock: true };
    expect(configuredPhotoGallery({ quietHours }).quietHours).toEqual(quietHours);
    for (const end of ['24:00', '22:30', '12:60', '9:30', '00:02:03']) {
      const bad = { ...quietHours, weekdays: { start: '22:30', end } };
      expect(quietHoursSchema.safeParse(bad).success).toBe(false);
      expect(configuredPhotoGallery({ quietHours: bad }).quietHours).toBeUndefined();
    }
  });

  it('keeps a valid automatic slideshow configuration', () => {
    expect(
      configuredPhotoGallery({ autoPlay: true, slideDurationSeconds: 18 })
    ).toEqual({ autoPlay: true, slideDurationSeconds: 18 });
  });

  it('uses safe manual defaults for missing or invalid values', () => {
    expect(configuredPhotoGallery(undefined)).toEqual(DEFAULT_PHOTO_GALLERY_SETTINGS);
    expect(
      configuredPhotoGallery({ autoPlay: 'yes', slideDurationSeconds: 1 })
    ).toEqual(DEFAULT_PHOTO_GALLERY_SETTINGS);
  });
});
