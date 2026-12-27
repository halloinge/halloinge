export const MAX_PICTURE_QUIZ_ENTRIES = 24;

export interface PictureQuizEntry {
  id: string;
  photoId: string;
  question: string;
  answer: string;
  conversationPrompt?: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

function text(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maximum ? normalized : null;
}

function objectId(value: unknown): string | null {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return OBJECT_ID_PATTERN.test(normalized) ? normalized : null;
  }
  if (value && typeof value === 'object' && typeof (value as { toString?: unknown }).toString === 'function') {
    const normalized = String(value).trim().toLowerCase();
    return OBJECT_ID_PATTERN.test(normalized) ? normalized : null;
  }
  return null;
}

/**
 * Keep the device snapshot small and reject malformed or duplicate quiz cards.
 * Photo existence is checked by the client when the matching image is loaded;
 * this also makes stale cards harmless if an older database contains one.
 */
export function configuredPictureQuizEntries(value: unknown): PictureQuizEntry[] {
  if (!Array.isArray(value)) return [];

  const entries: PictureQuizEntry[] = [];
  const ids = new Set<string>();
  const photoIds = new Set<string>();
  for (const candidate of value.slice(0, MAX_PICTURE_QUIZ_ENTRIES)) {
    if (!candidate || typeof candidate !== 'object') continue;
    const record = candidate as Record<string, unknown>;
    const id = text(record.id, 36)?.toLowerCase();
    const photoId = objectId(record.photoId);
    const question = text(record.question, 320);
    const answer = text(record.answer, 240);
    const conversationPrompt = text(record.conversationPrompt, 320);
    if (
      !id ||
      !UUID_PATTERN.test(id) ||
      ids.has(id) ||
      !photoId ||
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
