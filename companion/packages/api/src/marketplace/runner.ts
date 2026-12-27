import { ApiError } from '@internetderdinge/api';
import { z } from 'zod';
import { limitedJson } from './limited-json.js';
import { validImage } from './packages.js';

const unavailable = () => new ApiError(503, 'App-Backend ist nicht verfügbar.');
const ready = z.strictObject({ ready: z.literal(true) });

// Both directions carry plain data, never URLs, headers, Docker arguments, user IDs or secrets.
export function validJson(value: unknown, limit: number) {
  function safe(input: unknown, depth: number): boolean {
    if (depth > 16) return false;
    if (input === null || typeof input === 'string' || typeof input === 'boolean') return true;
    if (typeof input === 'number') return Number.isFinite(input);
    if (Array.isArray(input)) return input.every(entry => safe(entry, depth + 1));
    return typeof input === 'object' && Object.getPrototypeOf(input) === Object.prototype &&
      Object.entries(input).every(([key, entry]) => !key.includes('.') && !key.startsWith('$') &&
        !['__proto__', 'prototype', 'constructor'].includes(key) && safe(entry, depth + 1));
  }
  return safe(value, 0) && Buffer.byteLength(JSON.stringify(value)) <= limit;
}

const tokenFormat = /^[a-zA-Z0-9._~-]{32,256}$/;
const imageList = z.array(z.string().refine(validImage));
const approvals = z.strictObject({ images: imageList.max(256), staticImages: imageList });

function configuration(admin: boolean) {
  const base = URL.parse(process.env.OMAT_RUNNER_URL || '');
  const regular = process.env.OMAT_RUNNER_TOKEN ?? '';
  const token = admin ? process.env.OMAT_RUNNER_ADMIN_TOKEN ?? '' : regular;
  if (!base || !['https:', 'http:'].includes(base.protocol) || base.username || base.password ||
    base.pathname !== '/' || base.search || base.hash || !tokenFormat.test(regular) ||
    !tokenFormat.test(token) || (admin && token === regular)) return null;
  return { base, token };
}

export function imageManagementConfigured() {
  return configuration(true) !== null;
}

type Operation =
  | { action: 'check' | 'prepare' | 'approvals/approve' | 'approvals/revoke'; image: string }
  | { action: 'run'; image: string; input: unknown }
  | { action: 'approvals/list' };

async function request(operation: Operation) {
  const { action, ...body } = operation;
  const admin = action.startsWith('approvals/');
  const config = configuration(admin);
  if (!config || ('image' in operation && !validImage(operation.image))) throw unavailable();
  const { base, token } = config;
  try {
    const response = await fetch(new URL('/v1/' + action, base), {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body), redirect: 'error',
      signal: AbortSignal.timeout(action === 'prepare' ? 95_000 : action === 'run' ? 9000 : 3000),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      if (admin && response.status === 409) throw new ApiError(409, 'Die Freigabeliste kann nicht geändert werden.');
      if (!admin && response.status === 403) throw new ApiError(403, 'Docker-Image ist nicht freigegeben.');
      if (response.status === 429) throw new ApiError(429, 'App-Backend ist ausgelastet.');
      throw unavailable();
    }
    return await limitedJson(response, (action === 'approvals/list' ? 256 : 40) * 1024);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw unavailable();
  }
}

export async function listApprovedImages() {
  const result = approvals.safeParse(await request({ action: 'approvals/list' }));
  if (!result.success) throw unavailable();
  return result.data;
}

export async function changeImageApproval(action: 'approve' | 'revoke', image: string) {
  const result = ready.safeParse(await request({ action: `approvals/${action}`, image }));
  if (!result.success) throw unavailable();
  return result.data;
}

export async function backendAvailable(image?: string) {
  if (!image) return true;
  try {
    return ready.safeParse(await request({ action: 'check', image })).success;
  } catch {
    return false;
  }
}

export async function prepareBackend(image: string) {
  if (!ready.safeParse(await request({ action: 'prepare', image })).success) throw unavailable();
}

const output = z.strictObject({ result: z.unknown(), state: z.unknown().optional() });
export async function runBackend(image: string, input: { surface: 'device' | 'companion'; payload: unknown; state: unknown }) {
  const response = output.safeParse(await request({ action: 'run', image, input }));
  if (!response.success || !validJson(response.data.result, 16384) ||
    (response.data.state !== undefined && !validJson(response.data.state, 16384))) throw unavailable();
  return response.data;
}
