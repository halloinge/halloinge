import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRelease, verifyEnvelope } from '../../src/marketplace/github.js';
import { catalog, identifyPackage, packageDigest, parseAppPackage } from '../../src/marketplace/packages.js';
import { repoName, signatureBytes } from '../../src/marketplace/release-format.js';
import {
  backendAvailable, changeImageApproval, imageManagementConfigured, listApprovedImages, prepareBackend, runBackend, validJson,
} from '../../src/marketplace/runner.js';

const image = 'ghcr.io/house/app@sha256:' + 'b'.repeat(64);
const frame = { type: 'iframe', html: '<p>Hello</p>', css: '', script: 'omat.text("hello","Hi")' };
const app = {
  manifest: {
    id: 'community.test', name: 'Test', version: '1.0.0', sdkVersion: 2, network: [],
    permissions: { device: [], companion: ['backend.invoke'] }, backend: { image },
  }, device: frame, companion: frame,
};
const tag = 'v1.0.0';
const repo = 'house/app';
const keys = generateKeyPairSync('ed25519');
function signed(input: unknown) {
  const pkg = parseAppPackage(input);
  const bytes = signatureBytes(repo, tag, packageDigest(pkg));
  return {
    package: pkg, tag, repository: repo, publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    signature: sign(null, bytes, keys.privateKey).toString('base64'),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('signed GitHub releases', () => {
  it('accepts a pinned image or a frontend-only package and rejects unsigned code', () => {
    const pkg = parseAppPackage(app);
    expect(pkg).toEqual(app);
    expect(() => identifyPackage(pkg)).toThrow();
    const local = structuredClone(pkg);
    delete local.manifest.backend;
    expect(() => parseAppPackage(local)).toThrow();
    local.manifest.permissions.companion = [];
    expect(parseAppPackage(local)).toEqual(local);
    expect(() => parseAppPackage({ ...app, device: { ...frame, src: 'file' } })).toThrow();
    expect(() => parseAppPackage({ ...app, companion: { ...frame, script: 'a'.repeat(65537) } })).toThrow();
    for (const reference of ['ghcr.io/house/app:latest', 'docker.io/user/app', image + ' ', image + ':tag',
      'ghcr.io/foo/../app@sha256:' + 'a'.repeat(64)]) {
      expect(() => parseAppPackage({ ...app, manifest: { ...app.manifest, backend: { image: reference } } })).toThrow();
    }
    const grants = { device: ['items.list'], companion: [] };
    expect(() => parseAppPackage({ ...app, manifest: { ...app.manifest, permissions: grants } })).toThrow();
  });

  it('verifies content, tag and repository, including SDK1, and protects reserved identities', () => {
    const release = signed(app);
    expect(verifyEnvelope(release, repo, tag).github.digest).toBe(packageDigest(release.package));
    expect(() => verifyEnvelope(release, 'elsewhere/app', tag)).toThrow();
    expect(() => verifyEnvelope(release, repo, 'v1.0.1')).toThrow();
    expect(() => verifyEnvelope({ ...release, signature: 'invalid' }, repo, tag)).toThrow();
    expect(() => verifyEnvelope({ ...release, package: { ...app, device: { ...frame, script: 'changed' } } }, repo, tag)).toThrow();
    expect(() => verifyEnvelope(signed(catalog[0]), repo, tag)).toThrow();
    const list = structuredClone(catalog[0]);
    list.manifest.id = 'community.second-list';
    expect(verifyEnvelope(signed(list), repo, tag).package).toEqual(list);
  });

  it('accepts a GitHub URL or slug and never accepts arbitrary fetch destinations', async () => {
    expect(repoName('https://github.com/House/App.git')).toEqual(repo);
    const http = vi.fn();
    vi.stubGlobal('fetch', http);
    for (const repository of ['http://127.0.0.1/a', 'https://github.com@other.org/a/b', 'a/..', 'a/b?foo', 'a/a/b', 'a/%2e']) {
      await expect(getRelease({ repository })).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(getRelease({ repository: repo, tag: '../test' })).rejects.toMatchObject({ statusCode: 400 });
    expect(http).not.toHaveBeenCalled();
    const metadata = { tag_name: tag, draft: false, prerelease: false, assets: [{ id: 45, name: 'omat-release.json', size: 400 }] };
    for (const location of ['https://localhost/a', 'https://release-assets.githubusercontent.com/asset']) {
      http.mockResolvedValueOnce(Response.json(metadata))
        .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location } }));
      if (location.includes('localhost')) {
        await expect(getRelease({ repository: repo })).rejects.toMatchObject({ statusCode: 400 });
        expect(http).toHaveBeenCalledTimes(2);
      } else {
        http.mockResolvedValueOnce(Response.json(signed(app)));
        expect((await getRelease({ repository: repo, tag })).package).toEqual(app);
      }
    }
    expect(http.mock.calls[0][0]).toBe('https://api.github.com/repos/house/app/releases/latest');
    expect(http.mock.calls[1][0]).toBe('https://api.github.com/repos/house/app/releases/assets/45');
    expect(http.mock.calls[2][0]).toBe('https://api.github.com/repos/house/app/releases/tags/v1.0.0');
    http.mockResolvedValueOnce(Response.json(metadata)).mockResolvedValueOnce(new Response(' '.repeat(310000)));
    await expect(getRelease({ repository: repo })).rejects.toMatchObject({ statusCode: 502 });
  });
});

describe('runner boundary', () => {
  it('keeps approval credentials separate, pins requests and validates responses', async () => {
    const jobs = 'j'.repeat(48), admin = 's'.repeat(48);
    vi.stubEnv('OMAT_RUNNER_URL', 'http://worker:8787');
    vi.stubEnv('OMAT_RUNNER_TOKEN', jobs);
    const http = vi.fn();
    vi.stubGlobal('fetch', http);
    for (const token of ['', 'short', jobs]) {
      vi.stubEnv('OMAT_RUNNER_ADMIN_TOKEN', token);
      expect(imageManagementConfigured()).toBe(false);
      await expect(listApprovedImages()).rejects.toMatchObject({ statusCode: 503 });
    }
    vi.stubEnv('OMAT_RUNNER_ADMIN_TOKEN', admin);
    expect(imageManagementConfigured()).toBe(true);
    await expect(changeImageApproval('approve', 'ghcr.io/house/app:latest')).rejects.toMatchObject({ statusCode: 503 });
    expect(http).not.toHaveBeenCalled();
    http.mockResolvedValueOnce(Response.json({ ready: true }))
      .mockResolvedValueOnce(Response.json({ ready: true }))
      .mockResolvedValueOnce(Response.json({ images: [image], staticImages: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ images: ['ghcr.io/other/app:latest'], staticImages: [] }))
      .mockResolvedValueOnce(Response.json({ ready: true, extra: true }));
    await prepareBackend(image);
    await changeImageApproval('approve', image);
    expect(await listApprovedImages()).toEqual({ images: [image], staticImages: [] });
    await expect(changeImageApproval('revoke', image)).rejects.toMatchObject({ statusCode: 409 });
    await expect(listApprovedImages()).rejects.toMatchObject({ statusCode: 503 });
    await expect(changeImageApproval('approve', image)).rejects.toMatchObject({ statusCode: 503 });
    for (const [i, path] of ['prepare', 'approvals/approve', 'approvals/list', 'approvals/revoke'].entries()) {
      const [url, options] = http.mock.calls[i];
      expect(String(url)).toBe('http://worker:8787/v1/' + path);
      expect(options.headers.authorization).toBe('Bearer ' + (i ? admin : jobs));
      expect(options.redirect).toBe('error');
      expect(JSON.parse(options.body)).toEqual(i === 2 ? {} : { image });
    }
  });

  it('rejects invalid data, oversized payloads and excessive depth', () => {
    expect(validJson({ a: [true, null, 2] }, 1024)).toBe(true);
    for (const data of [{ $where: 'x' }, { constructor: null }, { a: { 'nested.key': 1 } }, 'ü'.repeat(513),
      JSON.parse('['.repeat(18) + '1' + ']'.repeat(18)), Infinity, undefined]) expect(validJson(data, 1024)).toBe(false);
  });

  it('refuses missing configuration, verifies allowlisting and validates output', async () => {
    vi.stubEnv('OMAT_RUNNER_URL', '');
    const http = vi.fn();
    vi.stubGlobal('fetch', http);
    expect(await backendAvailable(image)).toBe(false);
    expect(http).not.toHaveBeenCalled();
    vi.stubEnv('OMAT_RUNNER_URL', 'http://runner:8787');
    vi.stubEnv('OMAT_RUNNER_TOKEN', 'a'.repeat(64));
    http.mockResolvedValueOnce(Response.json({ ready: true }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ result: null, header: 'test' }))
      .mockResolvedValueOnce(Response.json({ result: 5, state: { count: 5 } }));
    expect(await backendAvailable(image)).toBe(true);
    await expect(prepareBackend(image)).rejects.toMatchObject({ statusCode: 403 });
    const input = { surface: 'device' as const, payload: {}, state: null };
    await expect(runBackend(image, input)).rejects.toMatchObject({ statusCode: 503 });
    expect(await runBackend(image, input)).toEqual({ result: 5, state: { count: 5 } });
    expect(JSON.parse(http.mock.calls[3][1].body)).toEqual({ image, input });
    expect(http.mock.calls[3][1].redirect).toBe('error');
  });
});
