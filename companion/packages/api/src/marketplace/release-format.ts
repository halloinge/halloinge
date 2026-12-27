// Canonical signature input shared by the publishing CLI and the server.
// A signature cannot be replayed under a different repository, tag or package.
import { createHash, createPublicKey, verify } from 'node:crypto';

export function repoName(value: string) {
  const raw = value.trim().replace(/^https:\/\/github\.com\//i, '').replace(/\/$/, '').replace(/\.git$/i, '');
  const [owner, repo, extra] = raw.split('/');
  if (extra !== undefined || !owner || !repo || owner.length > 39 ||
    !owner.split('-').every(part => /^[a-z0-9]+$/i.test(part)) ||
    !/^[a-z0-9_.-]{1,100}$/i.test(repo) || repo === '.' || repo === '..') {
    throw new Error('Ungültiges GitHub-Repository.');
  }
  return raw.toLowerCase();
}

export function signatureBytes(repository: string, tag: string, digest: string) {
  return Buffer.from(JSON.stringify(['omat-release/v1', repository, tag, digest]), 'utf8');
}

export function verifyReleaseKey(publicKey: string, signature: string, message: Buffer) {
  const der = Buffer.from(publicKey, 'base64');
  const proof = Buffer.from(signature, 'base64');
  if (der.length !== 44 || der.toString('base64') !== publicKey ||
    proof.length !== 64 || proof.toString('base64') !== signature) throw new Error('Ungültige Signatur.');
  const key = createPublicKey({ format: 'der', type: 'spki', key: der });
  if (key.asymmetricKeyType !== 'ed25519' || !verify(null, message, key, proof)) throw new Error('Signatur stimmt nicht.');
  return createHash('sha256').update(der).digest('hex');
}
