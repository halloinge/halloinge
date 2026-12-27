import type { DevicePictureQuizEntry } from "./devicePairing";

export const MAX_DEVICE_PICTURE_QUIZ_ENTRIES = 24;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHOTO_ID_PATTERN = /^[0-9a-f]{24}$/i;

function text(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maximum ? normalized : null;
}

/** Normalize the untrusted settings snapshot before quiz content reaches UI. */
export function pictureQuizEntriesFromSnapshot(
  value: unknown,
): DevicePictureQuizEntry[] {
  if (!Array.isArray(value)) return [];

  const entries: DevicePictureQuizEntry[] = [];
  const ids = new Set<string>();
  const photoIds = new Set<string>();
  for (const candidate of value.slice(0, MAX_DEVICE_PICTURE_QUIZ_ENTRIES)) {
    if (!candidate || typeof candidate !== "object") continue;
    const record = candidate as Record<string, unknown>;
    const id = text(record.id, 36)?.toLowerCase();
    const photoId = text(record.photoId, 24)?.toLowerCase();
    const question = text(record.question, 320);
    const answer = text(record.answer, 240);
    const conversationPrompt = text(record.conversationPrompt, 320);
    if (
      !id ||
      !UUID_PATTERN.test(id) ||
      ids.has(id) ||
      !photoId ||
      !PHOTO_ID_PATTERN.test(photoId) ||
      photoIds.has(photoId) ||
      !question ||
      !answer
    ) {
      continue;
    }
    ids.add(id);
    photoIds.add(photoId);
    entries.push({
      id,
      photoId,
      question,
      answer,
      ...(conversationPrompt ? { conversationPrompt } : {}),
    });
  }
  return entries;
}
