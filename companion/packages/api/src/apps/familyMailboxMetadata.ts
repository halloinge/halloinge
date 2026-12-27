import mongoose from 'mongoose';

export function mailboxMetadata(entry: any) {
  const createdAt = entry.createdAt || (
    mongoose.isValidObjectId(entry._id) ? new mongoose.Types.ObjectId(String(entry._id)).getTimestamp() : null
  );
  return {
    ...(createdAt ? { createdAt: new Date(createdAt).toISOString() } : {}),
    openedAt: entry.openedAt ? new Date(entry.openedAt).toISOString() : null,
  };
}

export function mailboxEntries(app: any) {
  const media = (app?.photos || []).map((entry: any, galleryPosition: number) => ({
    galleryPosition, id: String(entry._id), kind: 'media', description: entry.description || '',
    ...(entry.heart ? { heart: true } : {}),
    ...(entry.voiceAt ? { voiceAt: new Date(entry.voiceAt).toISOString() } : {}),
    contentType: entry.contentType, size: entry.size, ...mailboxMetadata(entry),
  }));
  const texts = (app?.homeScreenTexts || []).map((entry: any) => ({
    id: String(entry._id), kind: 'text', text: entry.text,
    backgroundColor: entry.backgroundColor, textColor: entry.textColor, ...mailboxMetadata(entry),
  }));
  return [...media, ...texts].sort((a, b) =>
    (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0) || b.id.localeCompare(a.id)
  );
}

