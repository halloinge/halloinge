/**
 * Export the approved image-generated artwork. The device app's checked-in
 * PNGs are the source for regular syncs. Pass --from to import new artwork.
 * Run from the repository root, optionally passing the website checkout.
 */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { from: { type: 'string' }, check: { type: 'boolean' } },
});
assert(positionals.length <= 1, 'Expected at most one website checkout');
const require = createRequire(new URL('../../companion/packages/api/package.json', import.meta.url));
const sharp = require('sharp');
const { apps, packageIcons } = JSON.parse(await readFile(new URL('../../apps/builtins.json', import.meta.url), 'utf8'));
const ids = [...apps.map(app => app.id), ...Object.values(packageIcons), 'settings'];
assert.equal(new Set(ids).size, ids.length, 'Duplicate menu icon ID');

const device = fileURLToPath(new URL('../public/menu-icons/familiar-v1/', import.meta.url));
const companion = fileURLToPath(new URL('../../companion/packages/web/public/menu-icons/familiar-v1/', import.meta.url));
const website = positionals[0] && resolve(positionals[0], 'public/menu-icons');
const outputs = [device, companion];
if (website) outputs.push(website);

// Validate the entire input set before replacing any existing files.
const artwork = new Map();
for (const id of ids) {
  assert(/^[a-z][a-z-]+$/.test(id), id);
  const filename = id + '.png';
  const input = await readFile(join(values.from ?? device, filename));
  const { width, height, hasAlpha, format } = await sharp(input).metadata();
  assert(format === 'png' && hasAlpha && width === height && width >= 512, filename);
  // Keep the approved canvas and transparent keyline when reducing to menu size.
  const png = values.from && width !== 512
    ? await sharp(input).resize(512, 512).png({ compressionLevel: 9 }).toBuffer()
    : input;
  const { data, info } = await sharp(png).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
  assert(info.width === 512 && info.height === 512 && png[25] === 6, filename);
  assert(data.includes(255) && data.includes(0), filename + ' needs opaque and transparent pixels');
  artwork.set(filename, png);
}

for (const directory of outputs) {
  if (!values.check) await mkdir(directory, { recursive: true });
  for (const [filename, png] of artwork) {
    if (directory === website && filename === 'settings.png') continue;
    const path = join(directory, filename);
    if (values.check) {
      assert(png.equals(await readFile(path)), 'Out of sync: ' + path);
    } else if (directory !== device || values.from) {
      await writeFile(path, png);
    }
  }
}
console.log(`${values.check ? 'Verified' : 'Exported'} ${artwork.size} menu icons` +
  (website ? ` and ${artwork.size - 1} website icons.` : '.'));
