import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const spotifySecretConfigured = () => (process.env.SPOTIFY_CONNECTION_ENCRYPTION_KEY?.trim().length || 0) >= 32;
const key = () => {
  if (!spotifySecretConfigured()) throw new Error('SPOTIFY_CONNECTION_ENCRYPTION_KEY must contain at least 32 characters');
  return createHash('sha256').update(process.env.SPOTIFY_CONNECTION_ENCRYPTION_KEY!.trim()).digest();
};
export const hashSpotifySecret = (value: string) => createHash('sha256').update(value).digest('hex');
export function encryptSpotifySecret(value: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(`spotify:${context}`));
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}
export function decryptSpotifySecret(value: string, context: string): string {
  const data = Buffer.from(value, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  decipher.setAAD(Buffer.from(`spotify:${context}`));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}
