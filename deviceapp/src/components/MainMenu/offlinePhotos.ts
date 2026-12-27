import { offlinePatient, PHOTO_CACHE } from "@/lib/offlineProfile";
import type { CompanionDisplayPhoto } from "./companionPhotos";

function cacheKey(patient: string, id: string) {
  return `/offline-photo/${encodeURIComponent(patient)}/${id}`;
}

export async function savedPhotoIds(patient: string) {
  if (offlinePatient() !== patient) return [];
  const keys = await (await caches.open(PHOTO_CACHE)).keys();
  return keys.flatMap(({ url }) => {
    const path = new URL(url).pathname;
    const id = path.split("/").pop() || "";
    return path === cacheKey(patient, id) && /^[a-f0-9]{24}$/i.test(id) ? [id] : [];
  });
}

export async function toggleSavedPhoto(patient: string, photo: CompanionDisplayPhoto) {
  if (offlinePatient() !== patient || !photo.src.startsWith("blob:") ||
      !photo.contentType.startsWith("image/") || !/^[a-f0-9]{24}$/i.test(photo.id)) throw new Error();
  const key = cacheKey(patient, photo.id);
  const cache = await caches.open(PHOTO_CACHE);
  if (await cache.delete(key)) return false;
  const response = await fetch(photo.src);
  const blob = await response.blob();
  if (!response.ok || !blob.size || blob.type !== photo.contentType || offlinePatient() !== patient) throw new Error();
  await cache.put(key, new Response(blob));
  return true;
}

export async function loadSavedPhotos(patient: string): Promise<CompanionDisplayPhoto[]> {
  if (offlinePatient() !== patient) return [];
  const cache = await caches.open(PHOTO_CACHE);
  const result: CompanionDisplayPhoto[] = [];
  for (const id of await savedPhotoIds(patient)) {
    const blob = await (await cache.match(cacheKey(patient, id)))?.blob();
    if (!blob?.size || !/^image\/(?:jpeg|png|gif|webp|avif)$/.test(blob.type)) continue;
    if (offlinePatient() !== patient) {
      result.forEach(photo => URL.revokeObjectURL(photo.src));
      return [];
    }
    result.push({ id, src: URL.createObjectURL(blob), kind: "media", contentType: blob.type,
      title: "Gespeichertes Foto", alt: "Gespeichertes Foto" });
  }
  return result;
}

export async function pruneSavedPhotos(patient: string, ids: Set<string>) {
  const cache = await caches.open(PHOTO_CACHE);
  for (const id of await savedPhotoIds(patient)) {
    if (!ids.has(id)) await cache.delete(cacheKey(patient, id));
  }
}
