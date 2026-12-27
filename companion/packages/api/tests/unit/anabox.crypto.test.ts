import { afterEach, describe, expect, it, vi } from 'vitest';
import { decryptAnaboxApiKey, encryptAnaboxApiKey } from '../../src/apps/anabox.crypto.js';

describe('ANABOX API key encryption', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('round-trips a key without storing the plaintext', () => {
    vi.stubEnv('ANABOX_CONNECTION_ENCRYPTION_KEY', 'test-secret-that-is-longer-than-thirty-two-characters');
    const apiKey = 'a'.repeat(64);
    const encrypted = encryptAnaboxApiKey(apiKey);

    expect(encrypted.apiKeyCiphertext).not.toContain(apiKey);
    expect(encrypted.apiKeyIv).not.toBe('');
    expect(encrypted.apiKeyAuthTag).not.toBe('');
    expect(decryptAnaboxApiKey(encrypted)).toBe(apiKey);
  });

  it('requires an explicit deployment secret', () => {
    vi.stubEnv('ANABOX_CONNECTION_ENCRYPTION_KEY', '');
    expect(() => encryptAnaboxApiKey('a'.repeat(64))).toThrow(/at least 32 characters/);
  });
});
