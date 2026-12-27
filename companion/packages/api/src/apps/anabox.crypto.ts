import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export type EncryptedAnaboxApiKey = {
  apiKeyCiphertext: string;
  apiKeyIv: string;
  apiKeyAuthTag: string;
};

const encryptionKey = (): Buffer => {
  const secret = process.env.ANABOX_CONNECTION_ENCRYPTION_KEY?.trim();
  if (!secret || secret.length < 32) {
    throw new Error('ANABOX_CONNECTION_ENCRYPTION_KEY must contain at least 32 characters');
  }
  return createHash('sha256').update(secret).digest();
};

export const encryptAnaboxApiKey = (apiKey: string): EncryptedAnaboxApiKey => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);

  return {
    apiKeyCiphertext: ciphertext.toString('base64'),
    apiKeyIv: iv.toString('base64'),
    apiKeyAuthTag: cipher.getAuthTag().toString('base64'),
  };
};

export const decryptAnaboxApiKey = (encrypted: EncryptedAnaboxApiKey): string => {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(encrypted.apiKeyIv, 'base64'));
  decipher.setAuthTag(Buffer.from(encrypted.apiKeyAuthTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(encrypted.apiKeyCiphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
};
