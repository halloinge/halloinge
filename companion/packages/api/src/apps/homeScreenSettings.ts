export const DEFAULT_HOME_SCREEN_SETTINGS = {
  showWeather: true,
  showNextCalendarEntry: true,
  announcement: null,
  albumItem: null,
  photoPresentation: null,
} as const;

export interface HomeScreenAnnouncement {
  title: string;
  body: string;
}

export interface HomeScreenPhotoPresentation {
  photoIds: string[];
  textIds: string[];
  startedAt: string;
  expiresAt: string;
}

export interface HomeScreenAlbumItem {
  kind: 'media' | 'text';
  id: string;
}

export interface HomeScreenSettings {
  showWeather: boolean;
  showNextCalendarEntry: boolean;
  announcement: HomeScreenAnnouncement | null;
  albumItem?: HomeScreenAlbumItem | null;
  photoPresentation: HomeScreenPhotoPresentation | null;
}

const PHOTO_ID_PATTERN = /^[a-f\d]{24}$/i;
const MAX_HOME_SCREEN_PHOTOS = 200;

const normalizedText = (value: unknown, maximum: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maximum) : '';

const normalizedObjectIds = (value: unknown): string[] =>
  Array.from(
    new Set(
      (Array.isArray(value) ? value : [])
        .filter((itemId): itemId is string => typeof itemId === 'string' && PHOTO_ID_PATTERN.test(itemId))
        .map((itemId) => itemId.toLowerCase())
    )
  ).slice(0, MAX_HOME_SCREEN_PHOTOS);

export function configuredHomeScreen(value: unknown, now = new Date()): HomeScreenSettings {
  const record = value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
  const albumValue = record?.albumItem;
  const album = albumValue && typeof albumValue === 'object' ? albumValue as Record<string, unknown> : null;
  const albumItem: HomeScreenAlbumItem | null = album && (album.kind === 'media' || album.kind === 'text') && typeof album.id === 'string' && PHOTO_ID_PATTERN.test(album.id)
    ? { kind: album.kind, id: album.id.toLowerCase() } : null;
  const announcementValue = record?.announcement;
  const announcementRecord =
    announcementValue && typeof announcementValue === 'object' && !Array.isArray(announcementValue)
      ? (announcementValue as Record<string, unknown>)
      : null;
  const title = normalizedText(announcementRecord?.title, 120);
  const body = normalizedText(announcementRecord?.body, 320);
  const photoPresentationValue = record?.photoPresentation;
  const photoPresentationRecord =
    photoPresentationValue && typeof photoPresentationValue === 'object' && !Array.isArray(photoPresentationValue)
      ? (photoPresentationValue as Record<string, unknown>)
      : null;
  const photoIds = normalizedObjectIds(photoPresentationRecord?.photoIds);
  const textIds = normalizedObjectIds(photoPresentationRecord?.textIds).slice(
    0,
    Math.max(0, MAX_HOME_SCREEN_PHOTOS - photoIds.length)
  );
  const startedAt =
    photoPresentationRecord?.startedAt instanceof Date ||
    typeof photoPresentationRecord?.startedAt === 'string' ||
    typeof photoPresentationRecord?.startedAt === 'number'
      ? new Date(photoPresentationRecord.startedAt)
      : null;
  const expiresAt =
    photoPresentationRecord?.expiresAt instanceof Date ||
    typeof photoPresentationRecord?.expiresAt === 'string' ||
    typeof photoPresentationRecord?.expiresAt === 'number'
      ? new Date(photoPresentationRecord.expiresAt)
      : null;
  const photoPresentation =
    photoIds.length + textIds.length > 0 &&
    startedAt &&
    expiresAt &&
    Number.isFinite(startedAt.getTime()) &&
    Number.isFinite(expiresAt.getTime()) &&
    startedAt.getTime() < expiresAt.getTime() &&
    expiresAt.getTime() > now.getTime()
      ? {
          photoIds,
          textIds,
          startedAt: startedAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
        }
      : null;

  return {
    showWeather:
      typeof record?.showWeather === 'boolean'
        ? record.showWeather
        : DEFAULT_HOME_SCREEN_SETTINGS.showWeather,
    showNextCalendarEntry:
      typeof record?.showNextCalendarEntry === 'boolean'
        ? record.showNextCalendarEntry
        : DEFAULT_HOME_SCREEN_SETTINGS.showNextCalendarEntry,
    albumItem,
    announcement: title ? { title, body } : null,
    photoPresentation,
  };
}
