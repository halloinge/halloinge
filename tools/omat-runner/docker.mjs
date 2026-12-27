import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { lstatSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const policy = [
  '--rm', '--interactive', '--pull=never', '--network=none', '--ipc=none',
  '--user=65532:65532', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
  '--no-healthcheck', '--log-driver=none', '--cgroupns=private',
  '--cpus=0.5', '--memory=128m', '--memory-swap=128m', '--pids-limit=32',
  '--ulimit=nofile=64:64', '--ulimit=core=0:0', '--label=io.omat.job=1',
];
const jobName = /^omat-job-([0-9]{13})-[a-f0-9-]{36}$/;

export function assertRootlessSocket(stat, { uid, gid }) {
  // Moby may set the sticky bit on sockets under XDG_RUNTIME_DIR.
  const mode = stat.mode & 0o7777;
  if (!stat.isSocket() || stat.uid !== uid || stat.gid !== gid || (mode !== 0o660 && mode !== 0o1660)) {
    throw new Error('Invalid rootless Docker socket type, owner or permissions');
  }
}

// A private CLI configuration prevents injection of user credentials and proxy
// variables into jobs. Never forward the service environment to Docker.
export function dockerClient(socket, rootless) {
  const config = mkdtempSync(join(tmpdir(), 'omat-cli-'));
  writeFileSync(join(config, 'config.json'), '{"auths":{"ghcr.io":{}}}', { mode: 0o600 });
  const env = { PATH: process.env.PATH, HOME: config, DOCKER_CONFIG: config };
  function invoke(args, { signal, input = '', limit = 64 * 1024 }) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      if (rootless) assertRootlessSocket(lstatSync(socket), rootless);
      const child = spawn('docker', ['--host', 'unix://' + socket, ...args], {
        env, stdio: ['pipe', 'pipe', 'pipe'], signal, killSignal: 'SIGKILL',
      });
      const chunks = [];
      let out = 0, err = 0;
      const fail = () => reject(new Error('Docker operation failed'));
      child.on('error', fail);
      child.stdin.on('error', () => { /* use process exit status */ });
      child.stdout.on('data', data => {
        out += data.length;
        if (out > limit) child.kill('SIGKILL');
        else chunks.push(data);
      });
      child.stderr.on('data', data => {
        err += data.length;
        if (err > 8192) child.kill('SIGKILL');
      });
      child.on('close', code => {
        if (code || code === null || out > limit || err > 8192) return fail();
        resolve(Buffer.concat(chunks));
      });
      child.stdin.end(input);
    });
  }
  return {
    invoke, backend: dockerBackend(invoke, rootless),
    close: () => rmSync(config, { recursive: true, force: true }),
  };
}

export async function assertLimits(invoke, signal, rootless) {
  const template = '{{json .SecurityOptions}}|{{.CgroupDriver}}|{{.CgroupVersion}}|{{.CPUCfsQuota}}|{{.MemoryLimit}}|{{.PidsLimit}}|{{.SwapLimit}}|{{.OSType}}';
  const info = await invoke(['info', '--format', rootless ? template + '|{{.ID}}' : template], { signal });
  const [security, driver, ...limits] = info.toString().trim().split('|');
  const options = JSON.parse(security);
  const id = rootless ? limits.pop() : undefined;
  const seccomp = 'name=seccomp,profile=builtin';
  if (!Array.isArray(options) || !['cgroupfs', 'systemd'].includes(driver) || limits.join('|') !== '2|true|true|true|true|linux'
      || !options.some(line => rootless ? line === seccomp : line.startsWith(seccomp))) {
    throw new Error('Docker resource limits or seccomp unavailable');
  }
  if (rootless && (driver !== 'systemd' || !options.includes('name=rootless') || !id || !/^[a-zA-Z0-9:-]+$/.test(id))) {
    throw new Error('Expected rootless Docker with systemd and a daemon ID');
  }
  return id;
}

export function dockerBackend(invoke, rootless) {
  // Pin the external daemon on startup, including for cleanup after a failed job.
  let daemonId;
  async function check(signal) {
    const id = await assertLimits(invoke, signal, rootless);
    daemonId ??= id;
    if (daemonId !== id) throw new Error('Docker worker identity changed');
  }

  async function remove(names, signal) {
    if (rootless) await check(signal);
    await invoke(['container', 'rm', '--force', ...names], { signal });
  }

  async function resolveImage(ref, signal, allowPull) {
    await check(signal);
    const inspect = () => invoke(['image', 'inspect', '--format', '{{json .}}', ref], { signal });
    let descriptor;
    try {
      descriptor = await inspect();
    } catch (error) {
      if (!allowPull || signal.aborted) throw error;
      if (rootless) await check(signal);
      await invoke(['pull', '--quiet', ref], { signal });
      if (rootless) await check(signal);
      descriptor = await inspect();
    }
    const { Id, Config, Os } = JSON.parse(descriptor);
    // Docker would create anonymous writable volumes for VOLUME instructions
    // even though our command line contains no volume flags.
    if (!/^sha256:[0-9a-f]{64}$/.test(Id) || Os !== 'linux' || !Config || Object.keys(Config.Volumes || {}).length) {
      throw new Error('Unsupported image');
    }
    return Id;
  }

  return {
    check,
    prepare: (image, signal) => resolveImage(image, signal, true),
    async run(image, input, signal) {
      const id = await resolveImage(image, signal, false);
      if (rootless) await check(signal);
      const name = 'omat-job-' + Date.now() + '-' + randomUUID();
      try {
        return await invoke(['run', '--name', name, ...policy, id], {
          signal, input: JSON.stringify(input) + '\n', limit: 33 * 1024,
        });
      } catch (error) {
        // Killing the attached Docker client alone does not stop a container.
        await remove([name], AbortSignal.timeout(1800)).catch(() => {});
        throw error;
      }
    },
    async reap() {
      // Recover only our own expired jobs after a crash or daemon disconnect.
      const signal = AbortSignal.timeout(5000);
      if (rootless) await check(signal);
      const output = await invoke(['container', 'ls', '--all', '--filter', 'label=io.omat.job=1', '--format', '{{.Names}}'], { signal });
      const expired = output.toString().split('\n').filter(name => {
        const match = jobName.exec(name);
        return match && Number(match[1]) < Date.now() - 30000;
      });
      if (expired.length) await remove(expired, signal);
    },
  };
}
