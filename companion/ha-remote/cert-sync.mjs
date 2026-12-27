import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { X509Certificate, createPrivateKey, createPublicKey } from 'node:crypto';
import { pathToFileURL } from 'node:url';
export function selectCertificate(data, hostname) {
  for (const resolver of Object.values(data)) for (const entry of resolver.Certificates || []) {
    if (entry.domain?.main !== hostname && !entry.domain?.sans?.includes(hostname)) continue;
    const cert = Buffer.from(entry.certificate, 'base64');
    const key = Buffer.from(entry.key, 'base64');
    const parsed = new X509Certificate(cert);
    if (!parsed.checkHost(hostname) || Date.parse(parsed.validTo) <= Date.now()) throw new Error('Invalid certificate');
    if (!parsed.publicKey.export({type:'spki',format:'der'}).equals(createPublicKey(createPrivateKey(key)).export({type:'spki',format:'der'}))) throw new Error('Certificate key mismatch');
    return { cert: cert.toString(), key: key.toString() };
  }
  throw new Error('Certificate pending');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let last = '';
  const sync = () => {
    try {
      const bundle = JSON.stringify(selectCertificate(JSON.parse(readFileSync('/acme/acme.json')), process.env.HA_REMOTE_TUNNEL_HOST));
      if (bundle === last) return;
      mkdirSync('/run/tls', { recursive: true, mode: 0o700 });
      writeFileSync('/run/tls/bundle.tmp', bundle, { mode: 0o600 });
      renameSync('/run/tls/bundle.tmp', '/run/tls/bundle.json');
      last = bundle;
      console.log('Tunnel certificate synchronized');
    } catch { /* ACME writes and initial issuance may be pending; retain last valid certificate. */ }
  };
  sync(); setInterval(sync, 30000);
}
