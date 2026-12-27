import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { openApprovals, validImage } from './approvals.mjs';
export { validImage };

const KiB = 1024;
const sizes = { request: 50 * KiB, input: 48 * KiB, field: 16 * KiB };

const tokenFormat = /^[A-Za-z0-9._~-]{32,256}$/;
const adminPaths = ['/v1/approvals/list', '/v1/approvals/approve', '/v1/approvals/revoke'];
const jobPaths = ['/v1/check', '/v1/prepare', '/v1/run'];

function rootlessId(env, key) {
  const raw = env[key];
  // Linux reserves (uid_t)-1 and (gid_t)-1. Never accept root or a blank override.
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,9}$/.test(raw) || Number(raw) >= 0xffffffff) {
    throw new Error('Invalid ' + key);
  }
  return Number(raw);
}

export function settings(env) {
  const token = env.OMAT_RUNNER_TOKEN;
  const adminToken = env.OMAT_RUNNER_ADMIN_TOKEN;
  const approvalsDir = env.OMAT_RUNNER_APPROVALS_DIR;
  const images = new Set(env.OMAT_RUNNER_IMAGES ? env.OMAT_RUNNER_IMAGES.split(',').map(s => s.trim()) : []);
  const host = env.OMAT_RUNNER_HOST || '127.0.0.1';
  const port = Number(env.OMAT_RUNNER_PORT || '8787');
  const socket = env.OMAT_DOCKER_SOCKET;
  if (!token || !tokenFormat.test(token)) throw new Error('Invalid OMAT_RUNNER_TOKEN');
  if (adminToken || approvalsDir) {
    if (!adminToken || !tokenFormat.test(adminToken) || adminToken === token) throw new Error('Invalid OMAT_RUNNER_ADMIN_TOKEN');
    if (!approvalsDir?.startsWith('/')) throw new Error('Invalid OMAT_RUNNER_APPROVALS_DIR');
  }
  if ((!images.size && !adminToken) || ![...images].every(validImage)) throw new Error('Invalid OMAT_RUNNER_IMAGES');
  if (!['127.0.0.1', '0.0.0.0'].includes(host)) throw new Error('Invalid OMAT_RUNNER_HOST');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid OMAT_RUNNER_PORT');
  if (!socket?.startsWith('/')) throw new Error('Set OMAT_DOCKER_SOCKET to a dedicated Docker Unix socket');
  let rootless;
  if (Object.hasOwn(env, 'OMAT_ROOTLESS_UID') || Object.hasOwn(env, 'OMAT_ROOTLESS_GID')) {
    rootless = { uid: rootlessId(env, 'OMAT_ROOTLESS_UID'), gid: rootlessId(env, 'OMAT_ROOTLESS_GID') };
    if (socket !== '/run/omat/docker.sock') throw new Error('Invalid OMAT_DOCKER_SOCKET for rootless worker');
  }
  return { token, images, socket, host, port, adminToken, approvalsDir, rootless };
}

function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function jsonSize(value) {
  return Buffer.byteLength(JSON.stringify(value));
}

// Reject values that JSON round-tripping or MongoDB would silently change.
function plainData(value, depth = 0) {
  if (depth > 16) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(item => plainData(item, depth + 1));
  return typeof value === 'object' && Object.entries(value).every(([key, child]) =>
    !key.includes('.') && !key.includes('\0') && !key.startsWith('$')
    && !['__proto__', 'constructor', 'prototype'].includes(key) && plainData(child, depth + 1));
}

export function decodeResult(bytes) {
  const output = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!(exactKeys(output, ['result']) || exactKeys(output, ['result', 'state']))
    || Object.values(output).some(value => !plainData(value) || jsonSize(value) > sizes.field)) throw new Error('Invalid output');
  return output;
}

async function bodyOf(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > sizes.request) return null;
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
}

function validInput(value) {
  return exactKeys(value, ['surface', 'payload', 'state']) && ['device', 'companion'].includes(value.surface)
    && plainData(value.payload) && plainData(value.state)
    && jsonSize(value) <= sizes.input && jsonSize(value.state) <= sizes.field;
}

export function createService({ token, images, adminToken, approvalsDir }, backend) {
  const auth = Buffer.from('Bearer ' + token);
  const adminAuth = adminToken ? Buffer.from('Bearer ' + adminToken) : null;
  const approvals = adminAuth ? openApprovals(approvalsDir, images) : null;
  const jobs = new Map();
  const server = http.createServer({
    maxHeaderSize: 4096, requestTimeout: 5000, headersTimeout: 5000, connectionsCheckingInterval: 1000,
  }, async (request, response) => {
    const reply = (code, value = { error: 'Request failed' }) => {
      if (response.destroyed) return;
      response.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', connection: 'close' });
      response.end(JSON.stringify(value));
    };
    const admin = adminPaths.includes(request.url);
    const expected = admin ? adminAuth : auth;
    const supplied = Buffer.from(request.headers.authorization || '');
    if (!expected || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return reply(401);
    if (request.method !== 'POST' || (!admin && !jobPaths.includes(request.url))) return reply(404);
    if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415);
    if (Number(request.headers['content-length']) > sizes.request) return reply(413);
    const run = request.url === '/v1/run';
    const list = request.url === '/v1/approvals/list';
    let body;
    try {
      body = await bodyOf(request);
      if (!exactKeys(body, list ? [] : run ? ['image', 'input'] : ['image']) || (run && !validInput(body.input))) return reply(400);
    } catch { return reply(400); }
    if (response.destroyed) return;
    const { image } = body;
    if (!list && !validImage(image)) return reply(admin ? 400 : 403);
    const revision = () => images.has(image) || approvals?.revision(image);
    let grant;
    try {
      if (admin) {
        if (list) return reply(200, { images: approvals.list(), staticImages: [...images].sort() });
        if (images.has(image)) return reply(409);
        if (request.url === '/v1/approvals/revoke') {
          approvals.revoke(image);
          for (const [job, ref] of jobs) if (ref === image) job.abort();
        } else if (!approvals.approve(image)) return reply(409);
        return reply(200, { ready: true });
      }
      grant = revision();
    } catch { return reply(503); }
    if (!grant) return reply(403);
    if (request.url === '/v1/check') return reply(200, { ready: true });
    if (jobs.size >= 2) return reply(429);
    const abort = new AbortController();
    jobs.set(abort, image);
    response.once('close', () => abort.abort());
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(run ? 5000 : 85000)]);
    try {
      const result = run ? await backend.run(image, body.input, signal) : await backend.prepare(image, signal);
      // Discard a result even when a revoked image has already been approved again.
      if (abort.signal.aborted || revision() !== grant) return reply(403);
      return reply(200, run ? decodeResult(result) : { ready: true });
    } catch {
      if (abort.signal.aborted) return reply(403);
      return reply(signal.aborted ? 504 : 502);
    } finally { jobs.delete(abort); }
  });
  if (approvals) server.once('close', () => approvals.close());
  server.maxConnections = 32;
  return server;
}
