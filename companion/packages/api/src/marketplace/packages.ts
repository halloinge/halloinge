// Shared by the Companion API and the offline developer tools. No database or
// network access. Parse into fresh objects in a fixed order before hashing.
import { createHash } from 'node:crypto';

export type Card = { title: string; body: string };
export type AppView =
  | { type: 'checklist'; quickAdd: string[]; freeText: true; canSetDone: boolean }
  | { type: 'cards'; cards: Card[] }
  | { type: 'iframe'; html: string; css: string; script: string };

export interface AppPackage {
  manifest: {
    id: string;
    name: string;
    version: string;
    sdkVersion: 1 | 2;
    backend?: { image: string };
    permissions: { device: string[]; companion: string[] };
    network: [];
  };
  device: AppView;
  companion: AppView;
}

export const MAX_PACKAGE_BYTES = 64 * 1024;
export const MAX_FRAME_PACKAGE_BYTES = 256 * 1024;

function validIdentity(id: string, version: string) {
  const [namespace, ...segments] = id.split('.');
  const parts = version.split('.');
  return ['private', 'community', 'official'].includes(namespace) && segments.length > 0 &&
    segments.every(segment => /^[a-z][a-z0-9-]*$/.test(segment)) &&
    parts.length === 3 && parts.every(part => /^(?:0|[1-9]\d{0,4})$/.test(part));
}

function requireValue(value: unknown, field: string): asserts value {
  if (!value) throw new Error('Ungültiges App-Paket – ' + field);
}

function fields<T extends string>(input: unknown, keys: T[]): Record<T, unknown> {
  requireValue(input && typeof input === 'object' && !Array.isArray(input) &&
    Object.keys(input).length === keys.length &&
    keys.every(key => Object.prototype.hasOwnProperty.call(input, key)), keys.join(', '));
  return input as Record<T, unknown>;
}

function label(value: unknown, length: number, field: string): string {
  requireValue(typeof value === 'string' && value === value.trim() && value.length > 0 &&
    value.length <= length && !/[<>\p{Cc}\p{Cf}\p{Cs}]/u.test(value), field);
  return value;
}

function view(input: unknown, companion: boolean): AppView {
  if ((input as {type?: unknown} | null)?.type === 'cards') {
    const { cards } = fields(input, ['type', 'cards']);
    requireValue(Array.isArray(cards) && cards.length >= 1 && cards.length <= 24, '1–24 Karten');
    return { type: 'cards', cards: cards.map(entry => {
      const card = fields(entry, ['title', 'body']);
      return { title: label(card.title, 80, 'Kartentitel'), body: label(card.body, 280, 'Kartentext') };
    }) };
  }
  const { type, quickAdd, freeText, canSetDone } = fields(input, ['type', 'quickAdd', 'freeText', 'canSetDone']);
  requireValue(type === 'checklist' && freeText === true && canSetDone === companion, 'Listenansicht');
  requireValue(Array.isArray(quickAdd) && quickAdd.length <= 6, 'maximal sechs Vorschläge');
  const suggestions = quickAdd.map(value => label(value, 32, 'Vorschlag'));
  requireValue(new Set(suggestions).size === suggestions.length, 'doppelte Vorschläge');
  return { type, quickAdd: suggestions, freeText, canSetDone };
}

function frame(input: unknown): AppView {
  const { type, html, css, script } = fields(input, ['type', 'html', 'css', 'script']);
  const code = (value: unknown, length: number) => {
    requireValue(typeof value === 'string' && value.length <= length && !value.includes('\0'), 'Quelltext');
    return value;
  };
  requireValue(type === 'iframe' && typeof html === 'string' && html.trim(), 'App-Ansicht');
  return { type, html: code(html, 32768), css: code(css, 16384), script: code(script, 65536) };
}

// Validate segments separately so even pathological names are cheap to reject.
export function validImage(image: unknown): image is string {
  if (typeof image !== 'string' || image.length > 256 || !image.startsWith('ghcr.io/')) return false;
  const [path, digest, extra] = image.slice(8).split('@');
  const [owner, ...names] = path.split('/');
  return extra === undefined && /^sha256:[a-f0-9]{64}$/.test(digest ?? '') &&
    owner.split('-').every(part => /^[a-z0-9]+$/.test(part)) && names.length > 0 &&
    names.every(name => name.split(/[._-]/).every(part => /^[a-z0-9]+$/.test(part)));
}

function complexPackage(pkg: Record<'manifest' | 'device' | 'companion', unknown>): AppPackage {
  const hasBackend = Object.prototype.hasOwnProperty.call(pkg.manifest, 'backend');
  const manifest = fields(pkg.manifest, ['id', 'name', 'version', 'sdkVersion', 'permissions', 'network',
    ...(hasBackend ? ['backend' as const] : [])]);
  const id = label(manifest.id, 80, 'App-ID');
  const name = label(manifest.name, 56, 'Name');
  const version = label(manifest.version, 17, 'Version');
  requireValue(validIdentity(id, version) && id.startsWith('community.'), 'Community-Kennung oder Version');
  requireValue(Array.isArray(manifest.network) && !manifest.network.length, 'Netzwerkzugriff');
  const grants = fields(manifest.permissions, ['device', 'companion']);
  const rights = (value: unknown) => {
    requireValue(Array.isArray(value) && (value.length === 0 ||
      (hasBackend && value.length === 1 && value[0] === 'backend.invoke')), 'Backend-Berechtigungen');
    return value.length ? ['backend.invoke'] : [];
  };
  const permissions = { device: rights(grants.device), companion: rights(grants.companion) };
  const result: AppPackage = {
    manifest: { id, name, version, sdkVersion: 2, permissions, network: [] },
    device: frame(pkg.device), companion: frame(pkg.companion),
  };
  if (hasBackend) {
    const { image } = fields(manifest.backend, ['image']);
    requireValue(validImage(image) && (permissions.device.length || permissions.companion.length), 'Backend-Image oder Zugriff');
    result.manifest.backend = { image };
  }
  requireValue(Buffer.byteLength(JSON.stringify(result)) <= MAX_FRAME_PACKAGE_BYTES, 'Paketgröße');
  return result;
}

export function parseAppPackage(input: unknown): AppPackage {
  const pkg = fields(input, ['manifest', 'device', 'companion']);
  if ((pkg.manifest as { sdkVersion?: unknown } | null)?.sdkVersion === 2) return complexPackage(pkg);
  const manifest = fields(pkg.manifest, ['id', 'name', 'version', 'sdkVersion', 'permissions', 'network']);
  const id = label(manifest.id, 80, 'App-ID');
  const name = label(manifest.name, 56, 'Name');
  const version = label(manifest.version, 17, 'Version');
  requireValue(validIdentity(id, version) && manifest.sdkVersion === 1, 'Kennung oder Version');
  requireValue(Array.isArray(manifest.network) && manifest.network.length === 0, 'Netzwerkzugriff');
  const device = view(pkg.device, false);
  const companion = view(pkg.companion, true);
  requireValue(device.type === companion.type, 'abweichende Ansichten');
  const grants = fields(manifest.permissions, ['device', 'companion']);
  const actions = device.type === 'checklist' ? ['items.list', 'items.add'] : [];
  const permissions = { device: actions, companion: actions.length ? [...actions, 'items.setDone'] : [] };
  for (const surface of ['device', 'companion'] as const) {
    const values = grants[surface];
    const expected = permissions[surface];
    requireValue(Array.isArray(values) && values.length === expected.length &&
      expected.every(action => values.includes(action)), 'Berechtigungen ' + surface);
  }
  const result: AppPackage = {
    manifest: { id, name, version, sdkVersion: 1, permissions, network: [] }, device, companion
  };
  requireValue(Buffer.byteLength(JSON.stringify(result)) <= MAX_PACKAGE_BYTES, 'Paketgröße');
  return result;
}

export function packageDigest(pkg: AppPackage): string {
  return createHash('sha256').update(JSON.stringify(parseAppPackage(pkg))).digest('hex');
}

// Only exact releases shipped with the server may carry a catalog badge.
// Namespace and display name alone never establish provenance.
const questions = [
  { title: 'Am Meer', body: 'Was gehört für dich zu einem schönen Urlaub?' },
  { title: 'Im Garten', body: 'Welche Blumen oder Kräuter magst du besonders?' },
  { title: 'Am Küchentisch', body: 'Was hast du früher am liebsten zusammen mit anderen gekocht?' },
];
const shopping = { type: 'checklist', quickAdd: ['Milch', 'Brot', 'Äpfel'], freeText: true };

const guessing = [
  { title: 'Rätsel 1', body: 'Ich habe viele Zähne und beiße nie. Was bin ich? Blättere für die Auflösung weiter.' },
  { title: 'Lösung 1', body: 'Ein Kamm. Wer hat die Antwort zuerst gewusst?' },
  { title: 'Rätsel 2', body: 'Was wird beim Trocknen nass?' },
  { title: 'Lösung 2', body: 'Ein Handtuch. Jetzt ist die andere Person mit einem Rätsel dran.' },
];
const packing = { type: 'checklist', quickAdd: ['Fahrkarte', 'Schlüssel', 'Trinkflasche', 'Regenschutz'], freeText: true };

export const catalog: AppPackage[] = [
  parseAppPackage({
    manifest: {
      id: 'community.einkaufsliste', name: 'Einkaufsliste', version: '1.0.0', sdkVersion: 1,
      permissions: { device: ['items.list', 'items.add'], companion: ['items.list', 'items.add', 'items.setDone'] },
      network: [],
    },
    device: { ...shopping, canSetDone: false },
    companion: { ...shopping, canSetDone: true },
  }),
  parseAppPackage({
    manifest: {
      id: 'official.erzaehlkarten', name: 'Erzählkarten', version: '1.0.0', sdkVersion: 1,
      permissions: { device: [], companion: [] }, network: [],
    },
    device: { type: 'cards', cards: questions },
    companion: { type: 'cards', cards: questions },
  }),
  parseAppPackage({
    manifest: {
      id: 'community.ratespiel', name: 'Rätsel für zwei', version: '1.0.0', sdkVersion: 1,
      permissions: { device: [], companion: [] }, network: [],
    },
    device: { type: 'cards', cards: guessing },
    companion: { type: 'cards', cards: guessing },
  }),
  parseAppPackage({
    manifest: {
      id: 'community.ausflug', name: 'Packliste für den Ausflug', version: '1.0.0', sdkVersion: 1,
      permissions: { device: ['items.list', 'items.add'], companion: ['items.list', 'items.add', 'items.setDone'] },
      network: [],
    },
    device: { ...packing, canSetDone: false },
    companion: { ...packing, canSetDone: true },
  }),
];

export function identifyPackage(input: unknown) {
  const pkg = parseAppPackage(input);
  requireValue(pkg.manifest.sdkVersion === 1, 'Code benötigt ein signiertes GitHub-Release.');
  const digest = packageDigest(pkg);
  const listed = catalog.find(entry => entry.manifest.id === pkg.manifest.id);
  requireValue(listed ? packageDigest(listed) === digest : !pkg.manifest.id.startsWith('official.'),
    'Diese App-ID ist für den Katalog reserviert.');
  const source: 'catalog' | 'private' = listed ? 'catalog' : 'private';
  return { package: pkg, digest, source };
}
