import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The generated folder is operator-only. Only registrations/ is mounted on
// the relay, and only the individual token is installed on its device.
const [base, destination] = process.argv.slice(2);
if (!destination || !base || base.length > 225 ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(base)) {
  throw Error('Usage: node provision.mjs connect.example.org PRIVATE_DIRECTORY');
}
const dir = resolve(destination);
const rel = relative(fileURLToPath(new URL('../../../', import.meta.url)), dir);
if (!(rel.startsWith('../') || isAbsolute(rel))) throw Error('Keep tokens outside the repository');
const id = randomBytes(12).toString('hex');
const host = id + '.' + base;
const token = randomBytes(32).toString('hex');
mkdirSync(dir, { recursive: true, mode: 0o700 });
mkdirSync(join(dir, 'registrations'), { recursive: true, mode: 0o755 });
mkdirSync(join(dir, host), { mode: 0o700 });
writeFileSync(join(dir, host, 'token'), token + '\n', { mode: 0o600, flag: 'wx' });
writeFileSync(join(dir, 'registrations', id), createHash('sha256').update(token).digest('hex') + '\n',
  { mode: 0o644, flag: 'wx' });
console.log(host);
