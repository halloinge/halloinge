const GITHUB_REPOSITORY = "halloinge/halloinge";
const GITHUB_RELEASE_API =
  `https://api.github.com/repos/${GITHUB_REPOSITORY}/releases/latest`;
const GITHUB_RELEASE_ASSET_API =
  `https://api.github.com/repos/${GITHUB_REPOSITORY}/releases/assets/`;
const GITHUB_API_VERSION = "2022-11-28";
const RELEASE_CACHE_MS = 60_000;

export const desktopReleaseAssets = {
  windows: "AvatarMediKi-windows-x64.exe",
  macos: "AvatarMediKi-mac-universal.dmg",
  android: "AvatarMediKi-android.apk",
  "linux-x64-deb": "AvatarMediKi-linux-amd64.deb",
  "linux-x64-appimage": "AvatarMediKi-linux-x86_64.AppImage",
  "linux-arm64-deb": "AvatarMediKi-linux-arm64.deb",
  "linux-arm64-appimage": "AvatarMediKi-linux-arm64.AppImage",
} as const;

export const desktopUpdateAssets = [
  "latest.yml",
  "latest-mac.yml",
  "latest-linux.yml",
  "latest-linux-arm64.yml",
  "AvatarMediKi-windows-x64.exe",
  "AvatarMediKi-windows-x64.exe.blockmap",
  "AvatarMediKi-mac-universal.zip",
  "AvatarMediKi-mac-universal.zip.blockmap",
  "AvatarMediKi-linux-x86_64.AppImage",
  "AvatarMediKi-linux-arm64.AppImage",
] as const;

export type DesktopReleaseAsset = keyof typeof desktopReleaseAssets;
export type DesktopUpdateAsset = (typeof desktopUpdateAssets)[number];

const allowedReleaseFilenames = new Set<string>([
  ...Object.values(desktopReleaseAssets),
  ...desktopUpdateAssets,
]);
const allowedUpdateFilenames = new Set<string>(desktopUpdateAssets);

type GithubRelease = Readonly<{
  assets?: unknown;
}>;

type GithubAsset = Readonly<{
  name?: unknown;
  url?: unknown;
}>;

type CachedRelease = Readonly<{
  expiresAt: number;
  assets: ReadonlyMap<string, string>;
}>;

export class DesktopReleaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function githubHeaders(accessToken: string, accept: string): HeadersInit {
  return {
    Accept: accept,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    "User-Agent": "AvatarMediKi-Device-App",
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
  };
}

function parseReleaseAssets(value: unknown): ReadonlyMap<string, string> {
  if (!value || typeof value !== "object") return new Map();
  const release = value as GithubRelease;
  if (!Array.isArray(release.assets)) return new Map();

  const assets = new Map<string, string>();
  for (const value of release.assets) {
    if (!value || typeof value !== "object") continue;
    const asset = value as GithubAsset;
    if (
      typeof asset.name !== "string" ||
      !allowedReleaseFilenames.has(asset.name) ||
      typeof asset.url !== "string" ||
      !asset.url.startsWith(GITHUB_RELEASE_ASSET_API)
    ) {
      continue;
    }
    assets.set(asset.name, asset.url);
  }
  return assets;
}

export function createDesktopReleaseService(options: {
  accessToken: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}) {
  const accessToken = options.accessToken;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  let cachedRelease: CachedRelease | null = null;

  async function loadReleaseAssets(): Promise<ReadonlyMap<string, string>> {
    if (cachedRelease && cachedRelease.expiresAt > now()) {
      return cachedRelease.assets;
    }

    let response: Response;
    try {
      response = await fetchImpl(GITHUB_RELEASE_API, {
        headers: githubHeaders(accessToken, "application/vnd.github+json"),
      });
    } catch {
      throw new DesktopReleaseError(
        "Der App-Download-Dienst ist momentan nicht erreichbar.",
        502,
      );
    }
    if (response.status === 404) {
      throw new DesktopReleaseError(
        "Es wurde noch keine App-Version veröffentlicht.",
        503,
      );
    }
    if (!response.ok) {
      throw new DesktopReleaseError(
        "Die aktuelle App-Version konnte nicht abgefragt werden.",
        502,
      );
    }

    const assets = parseReleaseAssets(await response.json().catch(() => null));
    cachedRelease = {
      expiresAt: now() + RELEASE_CACHE_MS,
      assets,
    };
    return assets;
  }

  async function downloadFilename(
    filename: string,
    options: { range?: string; signal?: AbortSignal } = {},
  ): Promise<{ filename: string; response: Response }> {
    const assetUrl = (await loadReleaseAssets()).get(filename);
    if (!assetUrl) {
      throw new DesktopReleaseError(
        "Dieses App-Paket ist in der aktuellen Version nicht verfügbar.",
        404,
      );
    }

    let response: Response;
    try {
      response = await fetchImpl(assetUrl, {
        headers: {
          ...githubHeaders(accessToken, "application/octet-stream"),
          ...(options.range && /^bytes=(?:\d+-\d*|-\d+)$/.test(options.range)
            ? { Range: options.range }
            : {}),
        },
        redirect: "follow",
        signal: options.signal,
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new DesktopReleaseError(
        "Das App-Paket konnte nicht geladen werden.",
        502,
      );
    }
    if ((response.status !== 200 && response.status !== 206) || !response.body) {
      throw new DesktopReleaseError(
        "Das App-Paket konnte nicht geladen werden.",
        502,
      );
    }
    return { filename, response };
  }

  async function download(
    assetKey: string,
    options: { range?: string; signal?: AbortSignal } = {},
  ): Promise<{ filename: string; response: Response }> {
    const filename = desktopReleaseAssets[assetKey as DesktopReleaseAsset];
    if (!filename) {
      throw new DesktopReleaseError("App-Paket nicht gefunden.", 404);
    }
    return downloadFilename(filename, options);
  }

  async function downloadUpdate(
    filename: string,
    options: { range?: string; signal?: AbortSignal } = {},
  ): Promise<{ filename: string; response: Response }> {
    if (!allowedUpdateFilenames.has(filename)) {
      throw new DesktopReleaseError("Desktop-Updatedatei nicht gefunden.", 404);
    }
    return downloadFilename(filename, options);
  }

  return { download, downloadUpdate };
}
