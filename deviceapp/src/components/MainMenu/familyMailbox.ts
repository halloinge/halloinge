import { pairedDeviceHeaders } from "@/lib/devicePairing";
import { getDeviceDiagnostics } from "@/lib/deviceDiagnostics";
import { allowLargeTransfers, largeAttachment } from "@/lib/dataSaver";
import { offlinePatient } from "@/lib/offlineProfile";
import { pruneSavedPhotos } from "./offlinePhotos";
import type { DeviceCredential } from '@/lib/devicePairing';
import type { CompanionDisplayPhoto } from './companionPhotos';

export type MailboxEntry = {
  size?: number; id: string; kind: 'media' | 'text' | 'greeting'; senderName?: string; poster?: string; contentType?: string; description?: string;
  heart?: boolean; text?: string; galleryPosition?: number; createdAt?: string; openedAt?: string | null;
};
const MEDIA_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
  'video/mp4', 'video/webm', 'video/quicktime',
  'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav',
]);

export function textPages(text: string, length = 280): string[] {
  const pages: string[] = [];
  let remaining = text.trim();
  while (remaining.length > length) {
    const breakAt = remaining.lastIndexOf(' ', length);
    const end = breakAt > length / 2 ? breakAt : length;
    pages.push(remaining.slice(0, end));
    remaining = remaining.slice(end).trimStart();
  }
  if (remaining) pages.push(remaining);
  return pages;
}

type Issue = { pages: { headline: string; text: string; photoId?: string }[] };

function paperPages(paper: Issue | undefined, album: CompanionDisplayPhoto[]): CompanionDisplayPhoto[] {
  if (!Array.isArray(paper?.pages) || paper.pages.length > 12) return [];
  const pages = paper.pages.filter(entry => typeof entry?.headline === "string" && typeof entry.text === "string");
  return pages.map((entry, index) => {
    // Reuse a loaded album image. Missing or deferred photos leave the text
    // readable. The article itself owns no blob URL or read receipt.
    const image = album.find(item => item.id === entry.photoId && item.contentType.startsWith("image/"));
    const title = entry.headline.slice(0, 36);
    return {
      id: "paper-" + index, src: "", description: title, title, alt: title, contentType: "text/plain",
      text: entry.text.slice(0, 130), galleryPosition: index - pages.length,
      paper: { page: index + 1, total: pages.length, photo: image && { src: image.src, alt: image.alt } },
    };
  });
}

export async function loadDeviceMailbox(credential: DeviceCredential, signal: AbortSignal, previous: readonly CompanionDisplayPhoto[] = [], selected?: { kind: "media" | "text"; id: string }, excluded: readonly string[] = [], include?: (entry: MailboxEntry) => boolean): Promise<CompanionDisplayPhoto[]> {
  const headers = { 'x-device-key': credential.deviceApiKey };
  const response = await fetch('/api/device-pairing/mailbox', { headers, signal, cache: 'no-store' });
  if (response.status >= 500) throw new TypeError("Mailbox unavailable");
  if (!response.ok) throw Object.assign(new Error('Mailbox unavailable'), { status: response.status });
  const data = await response.json() as { results: MailboxEntry[]; dataSaver?: boolean; paper?: Issue };
  if (!Array.isArray(data.results)) throw new Error('Invalid mailbox');
  const patient = offlinePatient();
  if (patient && !signal.aborted) {
    void pruneSavedPhotos(patient, new Set(data.results.map(item => item.id))).catch(() => {});
  }
  const entries = data.results.filter(entry => (!include || include(entry)) && !excluded.includes(entry.id) && /^[a-f\d]{24}$/i.test(entry.id) && (!selected || (entry.kind === selected.kind && entry.id.toLowerCase() === selected.id.toLowerCase())));
  const deferLarge = data.dataSaver === true && !await getDeviceDiagnostics()
    .then(({ network }) => allowLargeTransfers(network)).catch(() => false);
  let deferred = 0;
  const previousById = new Map(previous.map(entry => [entry.id, entry]));
  const previousUrls = new Set(previous.map(entry => entry.src));
  const loaded: Array<CompanionDisplayPhoto | undefined> = new Array(entries.length);
  let next = 0;
  const worker = async () => {
    while (!signal.aborted) {
      const index = next++;
      const entry = entries[index];
      if (!entry) return;
      if (entry.kind === 'greeting') {
        if (!entry.senderName?.trim() || !entry.poster || entry.poster.length > 500000 ||
          !/^data:image\/(jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(entry.poster) ||
          (entry.contentType !== 'video/mp4' && entry.contentType !== 'video/webm')) continue;
        const cached = previousById.get(entry.id);
        const title = 'Videogruß von ' + entry.senderName.trim().slice(0, 160);
        const greeting = { id: entry.id, greetingPoster: entry.poster, title, alt: title, description: title, contentType: entry.contentType };
        if (cached?.greetingPoster && cached.src) {
          loaded[index] = { ...greeting, src: cached.src };
          continue;
        }
        if (deferLarge && largeAttachment(entry.size)) { deferred++; continue; }
        try {
          const content = await fetch(`/api/device-pairing/video-greetings/${entry.id}`, { headers, signal, cache: 'no-store' });
          if (!content.ok) continue;
          const blob = await content.blob();
          if (!signal.aborted && blob.size && blob.size <= 8 * 1024 * 1024 && blob.type === entry.contentType) {
            loaded[index] = { ...greeting, src: URL.createObjectURL(blob) };
          }
        } catch { /* Other entries can still be displayed. */ }
        continue;
      }
      const metadata = { id: entry.id, heart: entry.heart === true, kind: entry.kind, galleryPosition: entry.galleryPosition, openedAt: entry.openedAt };
      if (entry.kind === 'text' && typeof entry.text === 'string') {
        loaded[index] = { ...metadata, src: '', title: 'Nachricht', alt: 'Nachricht', contentType: 'text/plain', text: entry.text.slice(0, 1000) };
        continue;
      }
      if (entry.kind !== 'media' || !MEDIA_TYPES.has(entry.contentType || '')) continue;
      const cached = previousById.get(entry.id);
      if (cached?.src && cached.contentType === entry.contentType) {
        const description = entry.description?.trim().slice(0, 500) || '';
        const label = cached.contentType.startsWith('audio/') ? 'Sprachnachricht' : cached.contentType.startsWith('video/') ? 'Video' : 'Foto';
        loaded[index] = { ...cached, ...metadata, description, title: description || label, alt: description || label };
        continue;
      }
      if (deferLarge && largeAttachment(entry.size)) {
        deferred++;
        continue;
      }
      try {
        const content = await fetch(`/api/proxy/devices/photos/${entry.id}`, { headers, signal, cache: 'no-store' });
        if (!content.ok) continue;
        const blob = await content.blob();
        const contentType = blob.type.toLowerCase();
        if (signal.aborted || !blob.size || blob.size > 35 * 1024 * 1024 || !MEDIA_TYPES.has(contentType)) continue;
        const description = entry.description?.trim().slice(0, 500) || '';
        const label = contentType.startsWith('audio/') ? 'Sprachnachricht' : contentType.startsWith('video/') ? 'Video' : 'Foto';
        loaded[index] = { ...metadata, src: URL.createObjectURL(blob), contentType, description, title: description || label, alt: description || label };
      } catch {
        // Keep other messages accessible when an individual attachment fails.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(entries.length, 4) }, worker));
  const result = loaded.filter((entry): entry is CompanionDisplayPhoto => Boolean(entry));
  if (signal.aborted) {
    result.forEach(entry => entry.src && !previousUrls.has(entry.src) && URL.revokeObjectURL(entry.src));
    throw new DOMException('Aborted', 'AbortError');
  }
  if (!selected && !include) result.unshift(...paperPages(data.paper, result));
  if (deferred && !result.length) throw new Error("waiting-for-wifi");
  if (entries.length && !result.length) throw new Error('Mailbox content unavailable');
  return result;
}

export async function markMailboxOpened(credential: DeviceCredential, entry: CompanionDisplayPhoto): Promise<boolean> {
  if (!entry.kind || !/^[a-f\d]{24}$/i.test(entry.id)) return false;
  try {
    const response = await fetch(`/api/device-pairing/mailbox/${entry.kind}/${entry.id}/opened`, {
      method: 'POST', headers: { 'x-device-key': credential.deviceApiKey },
    });
    return response.ok;
  } catch { return false; }
}

export async function reply(photoId: string, value: { heart: boolean } | { contentType: string; data: string }) {
  if (!/^[a-f0-9]{24}$/i.test(photoId)) return false;
  try {
    const response = await fetch(`/api/device-pairing/mailbox/media/${photoId}/reply`, {
      method: "POST",
      headers: pairedDeviceHeaders({ "content-type": "application/json" }),
      body: JSON.stringify(value),
    });
    return response.ok;
  } catch { return false; }
}
