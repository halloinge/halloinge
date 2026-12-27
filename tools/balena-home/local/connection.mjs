// Runs only in the Companion API container. No credentials enter the browser bundle.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const dir = '/var/lib/omat-connect/';
const read = path => existsSync(path) ? readFileSync(path, 'utf8').trim() : '';
function write(path, value) {
  writeFileSync(path + '.tmp', value, { mode: 0o600, flush: true });
  renameSync(path + '.tmp', path);
}
const hash = text => createHash('sha256').update(text).digest('hex');
export const standard = 'connect.halloinge.com';
export function server(value) {
  const name = String(value).trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, '');
  if (name.length > 225 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name)
    || /\.(localhost|local|internal)$/.test(name)) throw Error('Gib die Domain des Relays ohne Pfad oder Port ein, zum Beispiel relay.beispiel.de.');
  return name;
}
export function selectedRelay(input) {
  if (input.mode === 'local') return 'local';
  if (input.mode === 'standard') return standard;
  if (input.mode === 'custom') return server(input.server);
  throw Error('Wähle die Verbindung aus.');
}
export function normalize(value) {
  const code = String(value || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{16}$/.test(code)) throw Error('Prüfe den Einmalcode. Er hat 16 Zeichen.');
  return code;
}
function identity(base) {
  const file = dir + hash(base);
  if (!existsSync(file)) write(file, randomBytes(32).toString('hex'));
  const token = read(file);
  if (!/^[a-f0-9]{64}$/.test(token)) throw Error('Der Geräteschlüssel ist beschädigt.');
  return { token, id: hash('device:' + token).slice(0, 24) };
}
function active() {
  const value = read(dir + 'selection');
  return value && value !== 'local' ? server(value) : value;
}
export function init() {
  const base = active();
  const remote = base && base !== 'local';
  const host = remote ? identity(base).id + '.' + base : 'omat-lokal.local';
  const origin = 'https://' + host;
  if (remote) process.env.OMAT_CONNECT_HOST = host;
  else delete process.env.OMAT_CONNECT_HOST;
  Object.assign(process.env, {
    BETTER_AUTH_URL: origin, COMPANION_APP_URL: origin, FRONTEND_URL: origin + '/',
    CORS_WHITELIST: origin + ',' + process.env.SELF_HOST_DEVICE_URL,
    FHIR_PUBLIC_BASE_URL: origin + '/v1/fhir/R4',
  });
  write('/run/enrol/host', base ? host : 'pending');
}
export function settings() {
  const base = active();
  const previous = read(dir + 'previous');
  // Only remember successful registrations, never failed connection attempts.
  const relays = [...new Set([previous, ...read(dir + 'relays').split('\n')].filter(Boolean).map(server))];
  return { base, previous, relays, standard, origin: process.env.BETTER_AUTH_URL };
}
export async function configure(input) {
  const base = selectedRelay(input);
  if (base !== 'local') {
    const { relays } = settings();
    const resume = relays.includes(base) && !input.code;
    const code = resume ? '' : normalize(input.code);
    const { token, id } = identity(base);
    let response;
    try {
      response = await fetch('https://' + base + '/v1/session/' + id, {
        method: 'POST', body: code, headers: { authorization: 'Bearer ' + token },
        redirect: 'error', signal: AbortSignal.timeout(25000),
      });
    } catch { throw Error('Server nicht erreichbar. Prüfe WLAN und Serveradresse oder wähle „Nur lokal“.'); }
    if (response.status === 403) throw Error('Code ungültig, abgelaufen oder bereits verwendet. Prüfe den Code und den Server.');
    if (response.status !== 200 || (await response.json()).host !== id + '.' + base) {
      throw Error('Der Server konnte das Gerät nicht anmelden.');
    }
    write(dir + 'relays', [...new Set([base, ...relays])].join('\n'));
    write(dir + 'previous', base);
  }
  write(dir + 'selection', base);
  return { base };
}
