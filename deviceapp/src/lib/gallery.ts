import { addCalendarDays, calendarDate } from "./deviceDate";
import { z } from "zod";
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
export type Album = z.infer<typeof albumList>[number];
export type Review = z.infer<typeof reviewSchema>;
export function reviewDate(review: Review, now: Date, timeZone: string) {
  const local = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  const offset = minutes(local) - minutes(review.time);
  if ((offset + 1440) % 1440 >= review.minutes) return null;
  return addCalendarDays(calendarDate(now, timeZone), offset < 0 ? -1 : 0).toISOString().slice(0, 10);
}

export function albumOrder<T extends { id: string }>(photos: readonly T[], album?: Album): readonly T[] {
  if (!album) return photos;
  const byId = new Map(photos.map(photo => [photo.id, photo]));
  return album.photoIds.flatMap(id => byId.get(id) ?? []);
}
