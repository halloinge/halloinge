import { z } from 'zod';

export const albumList = z.array(z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(56),
  autoPlay: z.boolean(),
  photoIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).min(1).max(200)
    .refine(ids => new Set(ids).size === ids.length),
})).max(16).refine(albums => new Set(albums.map(album => album.id)).size === albums.length);

export const reviewSchema = z.object({
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.number().int().min(1).max(60),
  photos: z.boolean(), greetings: z.boolean(), calendar: z.boolean(),
}).refine(review => review.photos || review.greetings || review.calendar);

const localTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const quietPeriod = z.object({ start: localTime, end: localTime })
  .refine(({ start, end }) => start !== end);
export const quietHoursSchema = z.object({
  weekdays: quietPeriod.nullable(),
  weekend: quietPeriod.nullable(),
  showClock: z.boolean(),
});

export const MIN_PHOTO_SLIDE_DURATION_SECONDS = 3;
export const MAX_PHOTO_SLIDE_DURATION_SECONDS = 120;

export const DEFAULT_PHOTO_GALLERY_SETTINGS = {
  autoPlay: false,
  slideDurationSeconds: 10,
} as const;

export type PhotoGallerySettings = {
  autoPlay: boolean;
  slideDurationSeconds: number;
  albums?: z.infer<typeof albumList>;
  review?: z.infer<typeof reviewSchema>;
  quietHours?: z.infer<typeof quietHoursSchema>;
};

export const configuredPhotoGallery = (value: unknown): PhotoGallerySettings => {
  const record = value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
  const duration = Number(record.slideDurationSeconds);
  // Deleting the last photo in one album must not hide the remaining albums.
  const albums = albumList.safeParse(Array.isArray(record.albums)
    ? record.albums.filter(album => album?.photoIds?.length !== 0) : record.albums);
  const review = reviewSchema.safeParse(record.review);
  const quietHours = quietHoursSchema.safeParse(record.quietHours);
  return {
    ...(albums.success ? { albums: albums.data } : {}),
    ...(review.success ? { review: review.data } : {}),
    ...(quietHours.success ? { quietHours: quietHours.data } : {}),
    autoPlay: record.autoPlay === true,
    slideDurationSeconds:
      Number.isInteger(duration) &&
      duration >= MIN_PHOTO_SLIDE_DURATION_SECONDS &&
      duration <= MAX_PHOTO_SLIDE_DURATION_SECONDS
        ? duration
        : DEFAULT_PHOTO_GALLERY_SETTINGS.slideDurationSeconds,
  };
};
