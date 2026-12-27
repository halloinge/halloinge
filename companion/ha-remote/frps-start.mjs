import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
let child, last = '', stopping = false;
function refresh() {
  if (stopping) return;
  try {
    const bundle = readFileSync('/run/tls/bundle.json', 'utf8');
    if (child && bundle === last) return;
    if (child) { child.kill('SIGTERM'); return; }
    const {cert, key} = JSON.parse(bundle);
    writeFileSync('/tmp/fullchain.pem', cert, {mode:0o600});
    writeFileSync('/tmp/privkey.pem', key, {mode:0o600});
    last = bundle;
    child = spawn('frps', ['-c', '/etc/frp/frps.toml'], {stdio:'inherit'});
    child.on('error', () => process.exit(1));
    child.on('exit', () => { child = undefined; if (stopping) process.exit(0); });
  } catch { /* Wait for the certificate synchronizer. */ }
}
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => { stopping = true; clearInterval(timer); if (child) child.kill(signal); else process.exit(0); });
const timer = setInterval(refresh, 5000); refresh();
