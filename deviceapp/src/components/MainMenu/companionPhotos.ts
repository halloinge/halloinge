export type CompanionPhotoAccess = {
  apiUrl: string;
  deviceId: string;
  token: string;
};

export type CompanionDisplayPhoto = {
  id: string;
  src: string;
  title: string;
  description?: string;
  alt: string;
  contentType: string;
  kind?: "media" | "text";
  greetingPoster?: string;
  paper?: { page: number; total: number; photo?: { src: string; alt: string } };
  text?: string;
  heart?: boolean;
  openedAt?: string | null;
  galleryPosition?: number;
};

type CompanionPhotoListItem = {
  id: string;
  description: string;
  contentUrl: string;
  contentType: string;
};

type CompanionFetch = (input: string, init?: RequestInit) => Promise<Response>;

type LoadCompanionPhotosOptions = {
  signal?: AbortSignal;
  photoIds?: readonly string[];
  fetchImpl?: CompanionFetch;
  createObjectUrl?: (blob: Blob) => string;
};

const DEVICE_TOKEN_HEADER = "X-Device-Token";
const MAX_PHOTO_COUNT = 200;
const PHOTO_FETCH_CONCURRENCY = 4;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_BYTES = 35 * 1024 * 1024;
const SAFE_MEDIA_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizedHttpBaseUrl(
  value: string,
  browserLocation: string
): string | null {
  try {
    const url = new URL(value, browserLocation);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password
    ) {
      return null;
    }
    url.search = "";
    url.hash = "";
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.pathname === "/" ? url.origin : `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

export function resolveCompanionApiUrl(input: {
  configuredApiUrl: string;
  companionDeviceSocketUrl: string;
  browserLocation: string;
}): string | null {
  const configuredApiUrl = input.configuredApiUrl.trim();
  if (configuredApiUrl) {
    return normalizedHttpBaseUrl(configuredApiUrl, input.browserLocation);
  }

  const socketValue = input.companionDeviceSocketUrl.trim();
  if (!socketValue) return null;
  try {
    const socketUrl = new URL(socketValue, input.browserLocation);
    if (socketUrl.protocol === "ws:") socketUrl.protocol = "http:";
    else if (socketUrl.protocol === "wss:") socketUrl.protocol = "https:";
    else if (
      socketUrl.protocol !== "http:" &&
      socketUrl.protocol !== "https:"
    ) {
      return null;
    }
    if (socketUrl.username || socketUrl.password) return null;
    return socketUrl.origin;
  } catch {
    return null;
  }
}

export function companionPhotoAccess(input: {
  configuredApiUrl: string;
  companionDeviceSocketUrl: string;
  browserLocation: string;
  deviceId: string;
  token: string;
}): CompanionPhotoAccess | null {
  const deviceId = input.deviceId.trim();
  const token = input.token.trim();
  if (!deviceId || !token) return null;
  const apiUrl = resolveCompanionApiUrl(input);
  return apiUrl ? { apiUrl, deviceId, token } : null;
}

function listUrl(access: CompanionPhotoAccess): string {
  return `${access.apiUrl}/v1/companion/device-content/${encodeURIComponent(
    access.deviceId
  )}/photos`;
}

function parsePhotoItems(value: unknown): CompanionPhotoListItem[] {
  if (!isRecord(value) || !Array.isArray(value.results)) {
    throw new Error("The companion photo list response is invalid.");
  }

  const photos: CompanionPhotoListItem[] = [];
  const seenIds = new Set<string>();
  for (const valueItem of value.results.slice(0, MAX_PHOTO_COUNT)) {
    if (!isRecord(valueItem) || !isRecord(valueItem.urls)) continue;
    const id = typeof valueItem.id === "string" ? valueItem.id.trim() : "";
    const original =
      typeof valueItem.urls.original === "string"
        ? valueItem.urls.original.trim()
        : "";
    const thumbnail =
      typeof valueItem.urls.thumbnail === "string"
        ? valueItem.urls.thumbnail.trim()
        : "";
    const contentType =
      typeof valueItem.contentType === "string"
        ? valueItem.contentType.trim().toLowerCase()
        : "";
    // The gallery only needs a screen-sized image. Prefer the backend's
    // bounded thumbnail so large collections cannot exhaust kiosk memory.
    const contentUrl = contentType.startsWith("video/")
      ? original
      : thumbnail || original;
    if (!id || id.length > 160 || !contentUrl || seenIds.has(id)) continue;
    seenIds.add(id);
    photos.push({
      id,
      description:
        typeof valueItem.description === "string"
          ? valueItem.description.trim().slice(0, 500)
          : "",
      contentUrl,
      contentType,
    });
  }

  if (value.results.length > 0 && photos.length === 0) {
    throw new Error("The companion photo list contains no usable entries.");
  }
  return photos;
}

function authenticatedContentUrl(rawUrl: string, apiUrl: string): string {
  const base = new URL(`${apiUrl}/`);
  const content = new URL(rawUrl, base);
  if (
    (content.protocol !== "http:" && content.protocol !== "https:") ||
    content.origin !== base.origin ||
    content.username ||
    content.password
  ) {
    throw new Error("Companion photo content URL is not trusted.");
  }
  return content.toString();
}

function requestOptions(
  token: string,
  signal: AbortSignal | undefined
): RequestInit {
  return {
    cache: "no-store",
    headers: { [DEVICE_TOKEN_HEADER]: token },
    redirect: "error",
    signal,
  };
}

function assertSuccessfulResponse(response: Response, resource: string) {
  if (!response.ok) {
    throw new Error(
      `${resource} request failed with status ${response.status}.`
    );
  }
}

export async function loadCompanionPhotos(
  access: CompanionPhotoAccess,
  options: LoadCompanionPhotosOptions = {}
): Promise<CompanionDisplayPhoto[]> {
  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const createObjectUrl = options.createObjectUrl ?? URL.createObjectURL;
  const listResponse = await fetchImpl(
    listUrl(access),
    requestOptions(access.token, options.signal)
  );
  assertSuccessfulResponse(listResponse, "Photo list");

  let listValue: unknown;
  try {
    listValue = await listResponse.json();
  } catch {
    throw new Error("The companion photo list is not valid JSON.");
  }
  const selectedIds = options.photoIds
    ? new Set(options.photoIds.map((photoId) => photoId.toLowerCase()))
    : null;
  const photoItems = parsePhotoItems(listValue).filter(
    (photo) => !selectedIds || selectedIds.has(photo.id.toLowerCase())
  );
  if (photoItems.length === 0) return [];

  const loadedByIndex: Array<CompanionDisplayPhoto | undefined> = new Array(
    photoItems.length
  );
  let nextIndex = 0;
  const worker = async () => {
    while (!options.signal?.aborted) {
      const index = nextIndex++;
      if (index >= photoItems.length) return;
      const photo = photoItems[index];
      try {
        const contentUrl = authenticatedContentUrl(
          photo.contentUrl,
          access.apiUrl
        );
        const response = await fetchImpl(
          contentUrl,
          requestOptions(access.token, options.signal)
        );
        assertSuccessfulResponse(response, "Photo content");
        const blob = await response.blob();
        const contentType = blob.type.toLowerCase();
        const maximumBytes = contentType.startsWith("video/")
          ? MAX_VIDEO_BYTES
          : MAX_IMAGE_BYTES;
        if (
          blob.size <= 0 ||
          blob.size > maximumBytes ||
          !SAFE_MEDIA_TYPES.has(contentType)
        ) {
          throw new Error("Photo content is not a supported media file.");
        }
        const mediaLabel = contentType.startsWith("video/") ? "Video" : "Foto";
        const title = photo.description || `${mediaLabel} ${index + 1}`;
        loadedByIndex[index] = {
          id: photo.id,
          src: createObjectUrl(blob),
          title,
          description: photo.description,
          alt: photo.description || `${mediaLabel} aus der persönlichen Galerie.`,
          contentType,
        };
      } catch {
        // A broken image should not hide the remaining patient photos.
      }
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(PHOTO_FETCH_CONCURRENCY, photoItems.length) },
      () => worker()
    )
  );

  const loaded = loadedByIndex.filter((photo): photo is CompanionDisplayPhoto =>
    Boolean(photo)
  );
  if (loaded.length === 0) {
    throw new Error("No companion photo content could be loaded.");
  }
  return loaded;
}

export function revokeCompanionPhotoUrls(
  photos: readonly CompanionDisplayPhoto[],
  revokeObjectUrl: (url: string) => void = URL.revokeObjectURL
) {
  for (const photo of photos) revokeObjectUrl(photo.src);
}
