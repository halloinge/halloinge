import { generateKeyPairSync, sign, createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { catalog, packageDigest, parseAppPackage } from '../companion/packages/api/src/marketplace/packages.ts';
import { repoName, signatureBytes, verifyReleaseKey } from '../companion/packages/api/src/marketplace/release-format.ts';

const [command, ...args] = process.argv.slice(2);
if (command === 'keygen' && args.length === 1) {
  const { privateKey } = generateKeyPairSync('ed25519');
  writeFileSync(args[0], privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  console.log('Privater Schlüssel angelegt. Außerhalb des Repositorys sicher aufbewahren.');
} else if (command === 'sign' && args.length === 4) {
  const [repo, input, keyPath, out] = args;
  const repository = repoName(repo);
  const pkg = parseAppPackage(JSON.parse(readFileSync(input, 'utf8')));
  if (!pkg.manifest.id.startsWith('community.') || catalog.some(app => app.manifest.id === pkg.manifest.id)) {
    throw new Error('Das Release braucht eine eigene Community-Kennung.');
  }
  const tag = 'v' + pkg.manifest.version;
  const key = createPrivateKey(readFileSync(keyPath));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Ed25519-Schlüssel erforderlich.');
  const publicKey = createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
  const digest = packageDigest(pkg);
  const bytes = signatureBytes(repository, tag, digest);
  const signature = sign(null, bytes, key).toString('base64');
  const fingerprint = verifyReleaseKey(publicKey, signature, bytes);
  const envelope = { repository, tag, package: pkg, publicKey, signature };
  mkdirSync(out, { recursive: true });
  const path = join(out, 'omat-release.json');
  writeFileSync(path, JSON.stringify(envelope), { flag: 'wx' });
  console.log(JSON.stringify({ repository, tag, path, digest, fingerprint }, null, 2));
} else {
  console.error('node tools/omat-release.mjs keygen KEYFILE\nnode tools/omat-release.mjs sign OWNER/REPO FILE.omat KEYFILE OUT_DIR');
  process.exitCode = 1;
}
