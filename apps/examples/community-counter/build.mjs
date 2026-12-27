import { writeFileSync } from 'node:fs';
import { counterPackage } from './package.mjs';

const [image, file] = process.argv.slice(2);
if (!image || !/^ghcr\.io\/.+@sha256:[a-f0-9]{64}$/.test(image) || !file) {
  throw new Error('node build.mjs ghcr.io/owner/name@sha256:… OUTPUT.omat');
}
writeFileSync(file, JSON.stringify(counterPackage(image)), { flag: 'wx' });
