import { describe, expect, it } from 'vitest';
import { catalog, identifyPackage, packageDigest, parseAppPackage } from '../../src/marketplace/packages.js';

const shopping = () => structuredClone(catalog[0]);
const cards = () => structuredClone(catalog[1]);

describe('Omat package format', () => {
  it('pins bundled releases by normalized content and never trusts a claimed publisher', () => {
    for (const pkg of catalog) expect(identifyPackage(pkg).source).toBe('catalog');
    const changed = shopping();
    changed.manifest.permissions.companion.reverse();
    expect(packageDigest(changed)).toBe(packageDigest(catalog[0]));
    changed.manifest.name = 'Andere Liste';
    expect(() => identifyPackage(changed)).toThrow(/reserviert/);
    changed.manifest.id = 'official.liste';
    expect(() => identifyPackage(changed)).toThrow(/reserviert/);
    for (const id of ['private.meine-liste', 'community.haus.liste']) {
      changed.manifest.id = id;
      expect(identifyPackage(changed).source).toBe('private');
    }
  });

  it.each(['../foo', 'private.', 'community.foo..bar', 'private.Abc', 'private.foo/bar', 'weather',
    'official.1', 'private.' + 'x'.repeat(73)])('rejects invalid ID %s', id => {
    const pkg = shopping();
    pkg.manifest.id = id;
    expect(() => parseAppPackage(pkg)).toThrow();
  });

  it.each(['01.0.0', '1.0', '1.0.0-beta', '1.0.0.0', '1.100000.1'])('rejects invalid version %s', version => {
    const pkg = shopping();
    pkg.manifest.version = version;
    expect(() => parseAppPackage(pkg)).toThrow();
  });

  it('rejects code, network access, privilege escalation and incompatible views', () => {
    const pkg = shopping();
    const { device, manifest } = pkg;
    for (const change of [
      { script: 'foo.js' },
      { manifest: { ...manifest, sdkVersion: 2 } },
      { manifest: { ...manifest, network: ['*'] } },
      { device: { ...device, onClick: 'fetch' } },
      { device: { ...device, type: 'iframe' } },
      { device: { ...device, canSetDone: true } },
      { device: { ...device, quickAdd: ['Brot', 'Brot'] } },
      { companion: cards().companion },
      { companion: { ...pkg.companion, quickAdd: Array.from('abcdefg') } },
    ]) expect(() => parseAppPackage({ ...pkg, ...change })).toThrow();
    for (const permissions of [['items.add'], ['items.add', 'items.add'], ['items.list', 'items.setDone']]) {
      manifest.permissions.device = permissions;
      expect(() => parseAppPackage(pkg)).toThrow();
    }
  });

  it('rejects empty or oversized cards, links as fields, markup and hidden controls', () => {
    const pkg = cards();
    const card = { title: 'Tag', body: 'Wie ist das Wetter?' };
    for (const entries of [[], Array(25).fill(card), [{ ...card, url: 'https://example.org' }],
      [{ ...card, body: 'a'.repeat(281) }], [{ ...card, body: '<b>Hallo</b>' }],
      [{ ...card, title: 'Tag\u202e' }], [{ ...card, title: '' }]]) {
      expect(() => parseAppPackage({ ...pkg, device: { type: 'cards', cards: entries } })).toThrow();
    }
  });
});
