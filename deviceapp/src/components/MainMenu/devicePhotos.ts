import type { DeviceCredential } from "@/lib/devicePairing";
import type { CompanionDisplayPhoto } from "./companionPhotos";

type DevicePhoto = { id: string; description?: string; contentType: string; size: number };

const MEDIA_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

// Use the server's companion API configuration, just like device pairing/settings.
// The public WebSocket URL can point to a different environment.
const DEVICE_PHOTOS_URL = "/api/proxy/devices/photos";

export async function loadDevicePhotos(
  credential: DeviceCredential,
  signal?: AbortSignal,
  photoIds?: readonly string[],
): Promise<CompanionDisplayPhoto[]> {
  const headers = { "x-device-key": credential.deviceApiKey };
  const listResponse = await fetch(DEVICE_PHOTOS_URL, { headers, signal, cache: "no-store" });
  if (!listResponse.ok) throw new Error("Photo list could not be loaded");
  const list = (await listResponse.json()) as { results?: DevicePhoto[] };
  const selectedIds = photoIds
    ? new Set(photoIds.map((photoId) => photoId.toLowerCase()))
    : null;
  const photos = (list.results || []).filter(
    (photo) => !selectedIds || selectedIds.has(photo.id.toLowerCase()),
  );
  const loaded = await Promise.all(photos.map(async (photo, index): Promise<CompanionDisplayPhoto | null> => {
    const response = await fetch(`${DEVICE_PHOTOS_URL}/${encodeURIComponent(photo.id)}`, { headers, signal, cache: "no-store" });
    if (!response.ok) return null;
    const blob = await response.blob();
    const contentType = blob.type.toLowerCase() || photo.contentType.toLowerCase();
    if (!blob.size || !MEDIA_TYPES.has(contentType)) return null;
    // Legacy captions were generated from file names; only explicit descriptions are display text.
    const description = typeof photo.description === "string"
      ? photo.description.trim().slice(0, 500)
      : "";
    const mediaLabel = contentType.startsWith("video/") ? "Video" : "Foto";
    return {
      id: photo.id,
      src: URL.createObjectURL(blob),
      title: description || `${mediaLabel} ${index + 1}`,
      description,
      alt: description || `${mediaLabel} aus der persönlichen Galerie.`,
      contentType,
    } satisfies CompanionDisplayPhoto;
  }));
  return loaded.filter((photo): photo is CompanionDisplayPhoto => Boolean(photo));
}
