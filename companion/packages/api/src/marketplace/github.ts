import { ApiError } from '@internetderdinge/api';
import { z } from 'zod';
import { catalog, packageDigest, parseAppPackage } from './packages.js';
import { repoName, signatureBytes, verifyReleaseKey } from './release-format.js';
import { limitedJson } from './limited-json.js';

const tag = z.string().max(18).refine(value => value.startsWith('v') &&
  value.slice(1).split('.').length === 3 &&
  value.slice(1).split('.').every(n => /^(?:0|[1-9]\d{0,4})$/.test(n)));
const repository = z.string().trim().min(1).max(180);
export const hexDigest = z.string().regex(/^[a-f0-9]{64}$/);
export const githubProof = z.strictObject({ repository, tag, digest: hexDigest, fingerprint: hexDigest });
export type GithubProof = z.infer<typeof githubProof>;
const lookup = z.strictObject({ repository, tag: tag.optional() });
const assetName = 'omat-release.json';
const maxBytes = 300 * 1024;
const release = z.object({
  tag_name: tag, draft: z.literal(false), prerelease: z.literal(false),
  assets: z.array(z.object({ id: z.number().int().positive(), name: z.string(), size: z.number().int().nonnegative() })),
});
const envelope = z.strictObject({
  repository, tag, package: z.unknown(), publicKey: z.string().max(64), signature: z.string().max(100),
});

export function verifyEnvelope(input: unknown, repo: string, version: string) {
  const signed = envelope.parse(input);
  const pkg = parseAppPackage(signed.package);
  if (signed.repository !== repo || signed.tag !== version || version !== 'v' + pkg.manifest.version ||
    !pkg.manifest.id.startsWith('community.') || catalog.some(entry => entry.manifest.id === pkg.manifest.id)) {
    throw new Error('Release-Zuordnung stimmt nicht.');
  }
  const digest = packageDigest(pkg);
  const fingerprint = verifyReleaseKey(signed.publicKey, signed.signature, signatureBytes(repo, version, digest));
  return {
    package: pkg, github: { repository: repo, tag: version, digest, fingerprint },
    publisher: { publicKey: signed.publicKey, signature: signed.signature },
  };
}

const invalid = () => new ApiError(400, 'Ungültiges GitHub-Release, App-Paket oder Signatur.');
const unavailable = () => new ApiError(502, 'GitHub konnte nicht erreicht werden.');

async function fromGithub(path: string, asset: boolean, signal: AbortSignal) {
  // Construct requests locally. Do not fetch arbitrary URLs from submitted metadata.
  const response = await fetch('https://api.github.com/repos/' + path, {
    headers: {
      accept: asset ? 'application/octet-stream' : 'application/vnd.github+json',
      'user-agent': 'Omat-Community-Apps/1',
    },
    redirect: 'manual', signal,
  });
  let download = response;
  if (asset && response.status === 302) {
    await response.body?.cancel();
    const url = new URL(response.headers.get('location') ?? '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(url.hostname)) throw invalid();
    download = await fetch(url, { signal, redirect: 'error' });
  }
  if (download.status !== 200) {
    await download.body?.cancel();
    if (download.status === 404) throw new ApiError(404, 'Repository oder Release fehlt.');
    if (download.status === 429 || download.status === 403) throw new ApiError(429, 'GitHub-Anfragelimit erreicht.');
    throw unavailable();
  }
  return limitedJson(download, asset ? maxBytes : 1024 * 1024);
}

export async function getRelease(input: unknown) {
  const parsed = lookup.safeParse(input);
  if (!parsed.success) throw invalid();
  let repo: string;
  try {
    repo = repoName(parsed.data.repository);
  } catch {
    throw invalid();
  }
  const signal = AbortSignal.timeout(15_000);
  const base = repo + '/releases/';
  try {
    const target = parsed.data.tag ? 'tags/' + parsed.data.tag : 'latest';
    const metadata = release.safeParse(await fromGithub(base + target, false, signal));
    if (!metadata.success || (parsed.data.tag && metadata.data.tag_name !== parsed.data.tag)) throw invalid();
    const assets = metadata.data.assets.filter(entry => entry.name === assetName);
    if (!assets.length) throw new ApiError(404, 'omat-release.json fehlt im GitHub-Release.');
    if (assets.length !== 1 || assets[0].size < 1 || assets[0].size > maxBytes) throw invalid();
    const data = await fromGithub(base + 'assets/' + assets[0].id, true, signal);
    try {
      return verifyEnvelope(data, repo, metadata.data.tag_name);
    } catch {
      throw invalid();
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof SyntaxError) throw invalid();
    throw unavailable();
  }
}
