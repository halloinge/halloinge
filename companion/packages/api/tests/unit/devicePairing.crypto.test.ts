import { describe, expect, it } from 'vitest';
import {
  DEVICE_KEY_PREFIX,
  PAIRING_TTL_MS,
  createDeviceApiKey,
  createPairingId,
  createPairingSecret,
  hashSecret,
  pairingExpiresAt,
} from '../../src/devices/devicePairing.crypto.js';

describe('device pairing crypto', () => {
  it('creates high-entropy values with distinct stored hashes', () => {
    const pairingId = createPairingId();
    const pairingSecret = createPairingSecret();
    const apiKey = createDeviceApiKey();

    expect(pairingId).toMatch(/^[a-f0-9]{32}$/);
    expect(pairingSecret).toMatch(/^[a-f0-9]{64}$/);
    expect(apiKey).toMatch(/^avmk_[a-f0-9]{64}$/);
    expect(apiKey.startsWith(DEVICE_KEY_PREFIX)).toBe(true);
    expect(hashSecret(pairingSecret)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashSecret(pairingSecret)).not.toBe(pairingSecret);
  });

  it('expires a pairing after ten minutes', () => {
    const now = new Date('2026-07-12T12:00:00.000Z');
    expect(pairingExpiresAt(now).getTime() - now.getTime()).toBe(PAIRING_TTL_MS);
  });
});
