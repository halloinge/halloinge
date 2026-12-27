export type TextCard = { title: string; body: string };
export type Checklist = {
  type: "checklist";
  quickAdd: string[];
  freeText: true;
  canSetDone: boolean;
};
type AppView = Checklist | { type: "cards"; cards: TextCard[] };
type Permission = "items.list" | "items.add" | "items.setDone";
export type DataPackage = {
  manifest: {
    id: string;
    name: string;
    version: string;
    sdkVersion: 1;
    permissions: { device: Permission[]; companion: Permission[] };
    network: [];
  };
  device: AppView;
  companion: AppView;
};

export type FrameView = { type: "iframe"; html: string; css: string; script: string };
export type FramePackage = {
  manifest: {
    id: string;
    name: string;
    version: string;
    sdkVersion: 2;
    permissions: { device: "backend.invoke"[]; companion: "backend.invoke"[] };
    network: [];
    backend?: { image: string };
  };
  device: FrameView;
  companion: FrameView;
};
export type AppPackage = DataPackage | FramePackage;
export type GitHubReference = {
  repository: string;
  tag: string;
  digest: string;
  fingerprint: string;
};
export type GitHubRelease = {
  package: AppPackage;
  github: GitHubReference;
  backendAvailable: boolean;
};

export const maxPackageBytes = 64 * 1024;

// Reject unknown fields before showing a permission prompt or sending a file.
// The API validates the complete package again and determines its source.
function fields<T extends string>(value: unknown, ...keys: T[]): value is Record<T, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
  );
}

function label(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength &&
    value.trim() === value &&
    !/[<>\p{Cc}\p{Cf}\p{Cs}]/u.test(value)
  );
}

function validView(view: unknown, companion: boolean): view is AppView {
  if (fields(view, "type", "cards")) {
    return (
      view.type === "cards" &&
      Array.isArray(view.cards) &&
      view.cards.length >= 1 &&
      view.cards.length <= 24 &&
      view.cards.every(
        (card) => fields(card, "title", "body") && label(card.title, 80) && label(card.body, 280)
      )
    );
  }
  return (
    fields(view, "type", "quickAdd", "freeText", "canSetDone") &&
    view.type === "checklist" &&
    view.freeText === true &&
    view.canSetDone === companion &&
    Array.isArray(view.quickAdd) &&
    view.quickAdd.length <= 6 &&
    view.quickAdd.every((title) => label(title, 32)) &&
    new Set(view.quickAdd).size === view.quickAdd.length
  );
}

export function validPackage(pkg: unknown): pkg is DataPackage {
  if (
    !fields(pkg, "manifest", "device", "companion") ||
    !validView(pkg.device, false) ||
    !validView(pkg.companion, true) ||
    pkg.device.type !== pkg.companion.type
  )
    return false;

  const manifest = pkg.manifest;
  if (
    !fields(manifest, "id", "name", "version", "sdkVersion", "network", "permissions") ||
    !label(manifest.id, 80) ||
    !/^(?:private|community|official)\.[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/.test(manifest.id) ||
    !label(manifest.name, 56) ||
    !label(manifest.version, 17) ||
    !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/.test(manifest.version) ||
    manifest.sdkVersion !== 1 ||
    !Array.isArray(manifest.network) ||
    manifest.network.length ||
    !fields(manifest.permissions, "device", "companion")
  )
    return false;

  const permissions = manifest.permissions;
  const list = pkg.device.type === "checklist";
  return (["device", "companion"] as const).every((surface) => {
    const grants = permissions[surface];
    const expected = list ? ["items.list", "items.add"] : [];
    if (list && surface === "companion") expected.push("items.setDone");
    return (
      Array.isArray(grants) &&
      grants.length === expected.length &&
      expected.every((action) => grants.includes(action))
    );
  });
}

function frameView(view: unknown): view is FrameView {
  const part = (value: unknown, limit: number): value is string =>
    typeof value === "string" && value.length <= limit && !value.includes("\0");
  return (
    fields(view, "type", "html", "css", "script") &&
    view.type === "iframe" &&
    part(view.html, 32768) &&
    !!view.html.trim() &&
    part(view.css, 16384) &&
    part(view.script, 65536)
  );
}

// Even a valid SDK 2 package must come through the signed release endpoint.
// These shape checks guard the renderer. The server verifies the signature.
export function validFramePackage(value: unknown): value is FramePackage {
  if (
    !fields(value, "manifest", "device", "companion") ||
    !frameView(value.device) ||
    !frameView(value.companion)
  )
    return false;
  const manifest = value.manifest;
  const keys = ["id", "name", "version", "sdkVersion", "network", "permissions"] as const;
  if (!fields(manifest, ...keys) && !fields(manifest, ...keys, "backend")) return false;
  if (
    manifest.sdkVersion !== 2 ||
    !label(manifest.id, 80) ||
    !/^community\.[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/.test(manifest.id) ||
    !label(manifest.name, 56) ||
    !label(manifest.version, 17) ||
    !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/.test(manifest.version) ||
    !Array.isArray(manifest.network) ||
    manifest.network.length ||
    !fields(manifest.permissions, "device", "companion")
  )
    return false;

  const backend = "backend" in manifest;
  if (
    backend &&
    (!fields(manifest.backend, "image") ||
      !label(manifest.backend.image, 256) ||
      !/^ghcr\.io\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)+@sha256:[a-f0-9]{64}$/.test(
        manifest.backend.image
      ))
  )
    return false;
  const { device, companion } = manifest.permissions;
  const allowed = (permissions: unknown): permissions is string[] =>
    Array.isArray(permissions) &&
    (permissions.length === 0 ||
      (backend && permissions.length === 1 && permissions[0] === "backend.invoke"));
  return (
    allowed(device) &&
    allowed(companion) &&
    (!backend || !!(device.length + companion.length)) &&
    new TextEncoder().encode(JSON.stringify(value)).length <= 256 * 1024
  );
}

export function repositoryName(input: string) {
  const name = input
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/i, "")
    .toLowerCase();
  const [owner, repo, extra] = name.split("/");
  if (
    !owner ||
    !repo ||
    extra !== undefined ||
    owner.length > 39 ||
    !owner.split("-").every((part) => /^[a-z0-9]+$/.test(part)) ||
    !/^[a-z0-9_.-]{1,100}$/.test(repo) ||
    repo === "." ||
    repo === ".."
  )
    return undefined;
  return name;
}

export function validReference(value: unknown, version: string): value is GitHubReference {
  const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  return (
    fields(value, "repository", "tag", "digest", "fingerprint") &&
    label(value.repository, 140) &&
    repositoryName(value.repository) === value.repository &&
    value.tag === "v" + version &&
    hash(value.digest) &&
    hash(value.fingerprint)
  );
}

export function validRelease(value: unknown): value is GitHubRelease {
  return (
    fields(value, "package", "github", "backendAvailable") &&
    (validPackage(value.package) || validFramePackage(value.package)) &&
    value.package.manifest.id.startsWith("community.") &&
    validReference(value.github, value.package.manifest.version) &&
    typeof value.backendAvailable === "boolean"
  );
}

export function newerVersion(candidate: string, current: string) {
  const next = candidate.split(".").map(Number);
  const old = current.split(".").map(Number);
  const difference = next.findIndex((value, i) => value !== old[i]);
  return difference !== -1 && next[difference] > old[difference];
}

// A copy of a catalog package can open its listing. Never show a catalog
// badge on imported content. Use the actual server entry after comparison.
export function resolveImport(input: unknown, catalog: DataPackage[]) {
  if ((input as AppPackage | null)?.manifest?.sdkVersion === 2) {
    throw new Error("Interaktive Apps lassen sich nur über ein signiertes GitHub-Release installieren.");
  }
  if (!validPackage(input)) throw new Error("Diese Datei ist kein unterstütztes Hallo Inge-Paket.");
  const listed = catalog.find((app) => app.manifest.id === input.manifest.id);
  if (!listed) {
    if (input.manifest.id.startsWith("official.")) {
      throw new Error("Offizielle Apps sind nur über den Katalog verfügbar.");
    }
    return input;
  }
  // validPackage fixes all other fields (capabilities, flags, SDK and network).
  function content(view: AppView) {
    return view.type === "cards" ? view.cards.map(({ title, body }) => [title, body]) : view.quickAdd;
  }
  if (
    listed.manifest.version !== input.manifest.version ||
    listed.manifest.name !== input.manifest.name ||
    listed.device.type !== input.device.type ||
    (["device", "companion"] as const).some(
      (key) => JSON.stringify(content(listed[key])) !== JSON.stringify(content(input[key]))
    )
  ) {
    throw new Error("Diese Kennung gehört zu einer anderen App im Katalog.");
  }
  return listed;
}

export function addedPermissions(current: AppPackage["manifest"], before: AppPackage["manifest"]) {
  const labels = {
    "backend.invoke": "Eingaben an den App-Container senden",
    "items.add": "Einträge hinzufügen",
    "items.list": "Liste lesen",
    "items.setDone": "Einträge abhaken",
  };
  return (["device", "companion"] as const).flatMap(surface => {
    const existing = new Set<string>(before.permissions[surface]);
    return current.permissions[surface].filter(permission => !existing.has(permission))
      .map(permission => (surface === "device" ? "Gerät" : "Companion App") + " · " + labels[permission]);
  });
}
