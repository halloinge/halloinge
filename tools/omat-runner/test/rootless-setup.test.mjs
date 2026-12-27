import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
// Exercise the preflight functions without installing anything on the test host.
function check(command, ...args) {
  return spawnSync('bash', ['-c', 'source ./rootless-setup.sh\n' + command, 'test', ...args], {
    cwd, env: { PATH: process.env.PATH }, encoding: 'utf8',
  });
}

test('worker setup refuses root and accounts in privileged groups before installation', () => {
  const root = check('check_account 0');
  assert.notEqual(root.status, 0);
  assert.equal(root.stdout, '');
  assert.match(root.stderr, /unprivilegierter/);
  for (const group of ['root', 'sudo', 'wheel', 'docker']) {
    const result = check('id() { echo "omat-worker $group users"; }; group=$1; check_account 1234', group);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Gruppen/);
  }
});

test('worker setup emits only the owner and actual socket group after successful checks', () => {
  const info = 'name=rootless\nname=seccomp,profile=builtin\nname=cgroupns\nsystemd|2|true|true|true|true|linux';
  const valid = ['1234', '1234', '198765', '660', info];
  const run = (...args) => check('check_worker "$@"', ...args);
  const result = run(...valid);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'OMAT_ROOTLESS_UID=1234\nOMAT_ROOTLESS_GID=198765\n');
  assert.equal(run(...valid.with(3, '1660')).stdout, result.stdout);
  for (const [index, value] of [
    [1, '1001'], [2, '0'], [2, '1\nEXTRA=1'], [3, '600'], [3, '666'],
    [3, '1666'], [3, '2660'], [3, '4660'],
    [4, info.replace('name=rootless', 'name=rootlessx')], [4, info.replace('builtin', 'unconfined')],
    [4, info.replace('systemd', 'cgroupfs')], [4, info.replace('|2|', '|1|')],
    [4, info.replace('true', 'false')], [4, info.replace('true|linux', 'false|linux')],
  ]) {
    const response = run(...valid.with(index, value));
    assert.notEqual(response.status, 0);
    assert.equal(response.stdout, '');
  }
});
