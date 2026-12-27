import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../../', import.meta.url));
const env = { PATH: process.env.PATH, HOME: process.env.HOME };
const host = 'companion.example.invalid';
const device = 'device.example.invalid';
const generate = (...args) => spawnSync('bash', ['tools/dokploy-env.sh', ...args], { cwd, env, encoding: 'utf8' });

test('only opt-in installations get two independent runner credentials', () => {
  const normal = generate(host, device);
  assert.equal(normal.status, 0);
  assert.ok(!normal.stdout.includes('OMAT_RUNNER'));
  const upgrade = generate('--runner-only');
  assert.equal(upgrade.status, 0);
  const values = upgrade.stdout.trim().split('\n').map(line => line.split('='));
  assert.deepEqual(values.map(([key]) => key), ['OMAT_RUNNER_TOKEN', 'OMAT_RUNNER_ADMIN_TOKEN']);
  assert.ok(values.every(([, value]) => /^[0-9a-f]{64}$/.test(value)));
  assert.ok(values[0][1] !== values[1][1]);
  for (const args of [[], [host], [host, host], [host, device, 'typo'], ['--runner-only', host]]) {
    const invalid = generate(...args);
    assert.notEqual(invalid.status, 0);
    assert.equal(invalid.stdout, '');
  }
});

const compose = spawnSync('docker', ['compose', 'version'], { cwd, env }).status === 0;
const needsCompose = { skip: !compose && 'Requires the Docker Compose CLI' };
function composeModel(t) {
  const dir = mkdtempSync(join(tmpdir(), 'omat-compose-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'test.env');
  return function model(file, values, missing) {
    writeFileSync(path, values, { mode: 0o600 });
    const result = spawnSync('docker', ['compose', '--env-file', path, '-f', file, 'config', '--format', 'json'],
      { cwd, env, encoding: 'utf8' });
    if (missing) {
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes(missing));
      return;
    }
    assert.equal(result.status, 0, 'Compose configuration failed for ' + file);
    return JSON.parse(result.stdout);
  };
}

test('self-host stack isolates the nested daemon and scopes secrets and bootstrap to the API', needsCompose, t => {
  const model = composeModel(t);
  const standard = model('docker-compose.dokploy.full.yml', generate(host, device).stdout);
  assert.ok(!standard.services['omat-worker']);
  assert.equal(standard.services['companion-api'].environment.OMAT_RUNNER_BOOTSTRAP_ADMIN, 'false');
  for (const local of [false, true]) {
    const vars = generate(host, local ? '--local-device' : device, '--with-runner');
    assert.equal(vars.status, 0);
    const config = model('docker-compose.selfhost.yml',
      vars.stdout + (local ? 'OMAT_RUNNER_BOOTSTRAP_ADMIN=false\n' : ''));
    const api = config.services['companion-api'], worker = config.services['omat-worker'];
    const runner = config.services['omat-runner'];
    assert.equal(config.services.web.deploy.replicas, local ? 0 : 1);
    assert.equal(api.environment.OMAT_RUNNER_BOOTSTRAP_ADMIN, String(!local));
    assert.equal(api.environment.OMAT_RUNNER_URL, 'http://omat-runner:8787');
    for (const key of ['OMAT_RUNNER_TOKEN', 'OMAT_RUNNER_ADMIN_TOKEN']) {
      assert.ok(api.environment[key] && api.environment[key] === runner.environment[key]);
      assert.deepEqual(Object.keys(config.services).filter(k => config.services[k].environment?.[key]).sort(),
        ['companion-api', 'omat-runner']);
    }
    assert.equal(config.networks['omat-backends'].internal, true);
    assert.deepEqual(Object.keys(runner.networks), ['omat-backends']);
    assert.deepEqual(Object.keys(worker.networks), ['omat-pulls']);
    assert.ok(!api.volumes?.length && !runner.privileged && runner.read_only);
    assert.deepEqual(Object.keys(config.services).filter(k => config.services[k].privileged), ['omat-worker']);
    for (const service of [runner, worker]) {
      assert.ok(service.volumes.every(v => v.type === 'volume'));
      assert.ok(!service.ports?.length);
    }
    assert.equal(worker.command[0], 'dockerd');
    assert.ok(worker.command.includes('--host=unix://' + runner.environment.OMAT_DOCKER_SOCKET));
    assert.ok(!worker.command.some(arg => arg.includes('tcp://')));
    assert.ok(runner.volumes.some(v => v.source === 'omat-worker-socket' && v.read_only));
    assert.ok(runner.volumes.some(v => v.source === 'omat-approvals' &&
      v.target === runner.environment.OMAT_RUNNER_APPROVALS_DIR));
  }
});

test('rootless Compose only connects the runner to the dedicated user socket', needsCompose, t => {
  const model = composeModel(t);
  const file = 'docker-compose.rootless.yml';
  const uid = 'OMAT_ROOTLESS_UID=1234\n', gid = 'OMAT_ROOTLESS_GID=199123\n';
  const vars = generate(host, device, '--with-runner').stdout;
  model(file, vars + uid, 'OMAT_ROOTLESS_GID');
  model(file, vars + gid, 'OMAT_ROOTLESS_UID');
  const legacy = model('docker-compose.selfhost.yml', vars);
  for (const local of [false, true]) {
    const config = model(file, (local ? generate(host, '--local-device', '--with-runner').stdout +
      'OMAT_RUNNER_BOOTSTRAP_ADMIN=false\n' : vars) + uid + gid);
    const { services, networks, volumes } = config;
    const runner = services['omat-runner'], api = services['companion-api'];
    assert.equal(services.web.deploy.replicas, local ? 0 : 1);
    assert.equal(api.environment.OMAT_RUNNER_BOOTSTRAP_ADMIN, String(!local));
    assert.equal(api.environment.OMAT_RUNNER_URL, 'http://omat-runner:8787');
    assert.ok(!services['omat-worker'] && !networks['omat-pulls']);
    assert.ok(!volumes['omat-worker-data'] && !volumes['omat-worker-socket']);
    assert.deepEqual(volumes['omat-approvals'], legacy.volumes['omat-approvals']);
    assert.ok(runner.volumes.some(v => v.source === 'omat-approvals' &&
      v.target === runner.environment.OMAT_RUNNER_APPROVALS_DIR));
    assert.ok(Object.values(services).every(s => !s.privileged && !s.image?.includes('dind')));
    assert.ok(networks['omat-backends'].internal && !runner.ports?.length && runner.read_only);
    assert.deepEqual(Object.keys(runner.networks), ['omat-backends']);
    assert.deepEqual(runner.cap_drop, ['ALL']);
    assert.ok(runner.security_opt.includes('no-new-privileges:true'));
    assert.deepEqual(runner.group_add, ['199123']);
    assert.equal(runner.environment.OMAT_ROOTLESS_UID, '1234');
    assert.equal(runner.environment.OMAT_ROOTLESS_GID, '199123');
    assert.equal(runner.environment.OMAT_DOCKER_SOCKET, '/run/omat/docker.sock');
    const binds = Object.values(services).flatMap(s => s.volumes || []).filter(v => v.type === 'bind');
    assert.equal(binds.length, 1);
    const [socket] = binds;
    assert.ok(runner.volumes.includes(socket) && socket.read_only && !socket.bind?.create_host_path);
    assert.equal(socket.source, '/run/user/1234/docker.sock');
    assert.equal(socket.target, runner.environment.OMAT_DOCKER_SOCKET);
    for (const key of ['OMAT_RUNNER_TOKEN', 'OMAT_RUNNER_ADMIN_TOKEN']) {
      assert.ok(api.environment[key] && api.environment[key] === runner.environment[key]);
      assert.deepEqual(Object.keys(services).filter(k => services[k].environment?.[key]).sort(),
        ['companion-api', 'omat-runner']);
    }
    for (const key of ['OMAT_ROOTLESS_UID', 'OMAT_ROOTLESS_GID', 'OMAT_DOCKER_SOCKET']) {
      assert.deepEqual(Object.keys(services).filter(k => services[k].environment?.[key]), ['omat-runner']);
    }
  }
});
