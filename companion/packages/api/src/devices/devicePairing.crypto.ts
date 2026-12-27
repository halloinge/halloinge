import { createHash, randomBytes } from 'node:crypto';

export const PAIRING_TTL_MS = 10 * 60 * 1000;
export const DEVICE_KEY_PREFIX = 'avmk_';

export const hashSecret = (secret: string): string => createHash('sha256').update(secret, 'utf8').digest('hex');

export const createPairingId = (): string => randomBytes(16).toString('hex');

export const createPairingSecret = (): string => randomBytes(32).toString('hex');

export const createDeviceApiKey = (): string => `${DEVICE_KEY_PREFIX}${randomBytes(32).toString('hex')}`;

export const pairingExpiresAt = (now = new Date()): Date => new Date(now.getTime() + PAIRING_TTL_MS);
