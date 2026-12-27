import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {selectCertificate} from './cert-sync.mjs';
test('certificate sync selects only the requested hostname and verifies matching keys', () => {
 const dir=mkdtempSync(`${tmpdir()}/omat-cert-test-`);
 try {
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',`${dir}/key`,'-out',`${dir}/cert`,'-days','1','-subj','/CN=tunnel.example.org'],{stdio:'ignore'});
  const entry={domain:{main:'tunnel.example.org'},certificate:readFileSync(`${dir}/cert`).toString('base64'),key:readFileSync(`${dir}/key`).toString('base64')};
  const data={letsencrypt:{Certificates:[entry]}};
  assert.match(selectCertificate(data,'tunnel.example.org').cert,/BEGIN CERTIFICATE/);
  assert.throws(()=>selectCertificate(data,'other.example.org'));
  assert.throws(()=>selectCertificate({r:{Certificates:[{...entry,domain:{main:'other.example.org'}}]}},'other.example.org'));
  assert.throws(()=>selectCertificate({r:{Certificates:[{...entry,key:'invalid'}]}},'tunnel.example.org'));
 } finally {rmSync(dir,{recursive:true,force:true});}
});
