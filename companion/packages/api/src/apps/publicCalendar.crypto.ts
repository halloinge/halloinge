import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export type EncryptedPublicCalendarUrl = {
  urlCiphertext: string;
  urlIv: string;
  urlAuthTag: string;
};

const encryptionKey = (): Buffer => {
  const secret = process.env.PUBLIC_CALENDAR_ENCRYPTION_KEY?.trim();
  if (!secret || secret.length < 32) {
    throw new Error('PUBLIC_CALENDAR_ENCRYPTION_KEY must contain at least 32 characters');
  }
  return createHash('sha256').update(secret).digest();
};

export const encryptPublicCalendarUrl = (url: string, patientId: string): EncryptedPublicCalendarUrl => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`public-calendar:${patientId.toLowerCase()}`, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(url, 'utf8'), cipher.final()]);

  return {
    urlCiphertext: ciphertext.toString('base64'),
    urlIv: iv.toString('base64'),
    urlAuthTag: cipher.getAuthTag().toString('base64'),
  };
};

export const decryptPublicCalendarUrl = (encrypted: EncryptedPublicCalendarUrl, patientId: string): string => {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(encrypted.urlIv, 'base64'));
  decipher.setAAD(Buffer.from(`public-calendar:${patientId.toLowerCase()}`, 'utf8'));
  decipher.setAuthTag(Buffer.from(encrypted.urlAuthTag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted.urlCiphertext, 'base64')), decipher.final()]).toString('utf8');
};
