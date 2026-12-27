import { createHash, randomUUID } from 'node:crypto';
import { ApiError } from '@internetderdinge/api';
import { z } from 'zod';
import { getRelease, githubProof, hexDigest, verifyEnvelope, type GithubProof } from './github.js';
import { backendAvailable, prepareBackend, runBackend, validJson } from './runner.js';
import { database } from '../auth/directory.js';
import { objectId, validateGrants, type Actor, type Scope } from './access.js';
import { identifyPackage, packageDigest, parseAppPackage, validImage, type AppPackage } from './packages.js';

type Item = { id: string; title: string; done: boolean; revision: number; receipt: string };
type Installation = Scope & {
  appId: string;
  package: AppPackage;
  digest: string;
  source: 'catalog' | 'private' | 'github';
  github?: GithubProof;
  publisher?: { publicKey: string; signature: string };
  stateJson?: string;
  stateRevision?: number;
  deviceIds: string[];
  enabled: boolean;
  items: Item[];
};

// Container work and downloads may outlive a permission change. Refresh the
// subject from the original authenticated request before committing a result.
type ReloadActor = () => Promise<Actor>;
async function assertCurrent(actor: Actor, reload: ReloadActor, manage: boolean) {
  const next = await reload();
  if (next.surface !== actor.surface || next.id !== actor.id || next.organization !== actor.organization ||
    next.patient !== actor.patient) throw denied();
  if (manage) requireManager(next);
}

const installations = () => database().collection<Installation>('marketplaceInstallations');
const scopeOf = ({ organization, patient }: Scope) => ({ organization, patient });
const visibility = (actor: Actor) => ({
  ...scopeOf(actor), ...(actor.surface === 'device' ? { enabled: true, deviceIds: actor.id } : {}),
});
const conflict = () => new ApiError(409, 'Die App wurde geändert. Bitte neu laden.');
const denied = () => new ApiError(403, 'Diese Aktion ist nicht freigegeben.');
function requireManager(actor: Actor) {
  if (actor.surface !== 'companion' || !actor.canManage) throw denied();
}
const maxItems = 500;

const deviceIds = z.array(z.string().regex(objectId)).max(100).refine(ids => new Set(ids).size === ids.length);
const installBody = z.union([
  z.strictObject({ package: z.unknown(), deviceIds }),
  z.strictObject({ github: githubProof, deviceIds }),
]);
const patchBody = z.strictObject({ enabled: z.boolean().optional(), deviceIds: deviceIds.optional() })
  .refine(body => body.enabled !== undefined || body.deviceIds !== undefined);
const installationId = z.string().regex(objectId).optional();
const actionBody = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('items.add'), installationId,
    title: z.string().trim().min(1).max(160).regex(/^[^\p{Cc}]+$/u),
    additionalTitles: z.array(z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]+$/u)).max(23).optional(),
    operationId: z.string().regex(/^[\w.-]{1,100}$/),
  }),
  z.strictObject({
    action: z.literal('items.setDone'), installationId,
    id: z.uuid(), done: z.boolean(), expectedRevision: z.number().int().positive(),
  }),
]);

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new ApiError(400, 'Ungültige Eingabe.');
  return result.data;
}

function packageFor(appId: string, input: unknown) {
  let release: ReturnType<typeof identifyPackage>;
  try {
    release = identifyPackage(input);
  } catch {
    throw new ApiError(400, 'Ungültiges App-Paket oder reservierte App-ID.');
  }
  if (appId !== release.package.manifest.id) throw new ApiError(400, 'Die App-ID stimmt nicht überein.');
  return release;
}

function newer(candidate: string, previous: string) {
  const parts = previous.split('.').map(Number);
  for (const [i, part] of candidate.split('.').map(Number).entries()) {
    if (part !== parts[i]) return part > parts[i];
  }
  return false;
}

function assertPublisher(existing: Installation | null, proof: GithubProof) {
  if (existing && (existing.source !== 'github' || existing.github?.repository !== proof.repository ||
    existing.github.fingerprint !== proof.fingerprint)) {
    throw new ApiError(409, 'Herkunft oder Signaturschlüssel der installierten App weicht ab.');
  }
}

export async function previewGithub(actor: Actor, input: unknown) {
  requireManager(actor);
  const release = await getRelease(input);
  const existing = await installations().findOne({ ...scopeOf(actor), appId: release.package.manifest.id });
  assertPublisher(existing, release.github);
  return {
    package: release.package, github: release.github,
    backendAvailable: await backendAvailable(release.package.manifest.backend?.image),
  };
}

async function reviewedRelease(proof: GithubProof) {
  const { repository, tag } = proof;
  const release = await getRelease({ repository, tag });
  if (release.github.repository !== repository || release.github.tag !== tag ||
    release.github.digest !== proof.digest || release.github.fingerprint !== proof.fingerprint) throw conflict();
  return release;
}

// An operator confirms the displayed digest. The signed release is the only
// source of the image that the server can send to the runner for approval.
const imageBody = z.strictObject({ image: z.string().refine(validImage) });
const approvalBody = imageBody.extend({ github: githubProof });

export async function reviewedImage(actor: Actor, input: unknown) {
  requireManager(actor);
  const { github, image } = parse(approvalBody, input);
  const release = await reviewedRelease(github);
  const { id: appId, backend } = release.package.manifest;
  if (!backend || backend.image !== image) throw conflict();
  const existing = await installations().findOne({ ...scopeOf(actor), appId });
  assertPublisher(existing, github);
  return backend.image;
}

export function revocationImage(input: unknown) {
  return parse(imageBody, input).image;
}

async function verifiedGithub(appId: string, proof: GithubProof, existing: Installation | null) {
  assertPublisher(existing, proof);
  const release = await reviewedRelease(proof);
  if (release.package.manifest.id !== appId) throw conflict();
  return { ...release, digest: proof.digest, source: 'github' as const };
}

export async function install(actor: Actor, appId: string, input: unknown, reload: ReloadActor) {
  requireManager(actor);
  const body = parse(installBody, input);
  const local = 'github' in body ? null : packageFor(appId, body.package);
  await validateGrants(actor, body.deviceIds);
  const key = { ...scopeOf(actor), appId };
  const existing = await installations().findOne(key);
  const data = 'github' in body ? await verifiedGithub(appId, body.github, existing) : local!;
  if (existing && (existing.source !== data.source || existing.package.device.type !== data.package.device.type ||
    !newer(data.package.manifest.version, existing.package.manifest.version))) {
    throw new ApiError(409, 'Bitte eine neuere Version derselben App wählen.');
  }
  if (data.package.manifest.backend) await prepareBackend(data.package.manifest.backend.image);
  if (data.source === 'github') {
    await assertCurrent(actor, reload, true);
    await validateGrants(actor, body.deviceIds);
  }
  if (!existing) {
    try {
      await installations().insertOne({ ...key, ...data, deviceIds: body.deviceIds, enabled: true, items: [] });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw conflict();
      throw error;
    }
    return;
  }
  // Only an explicit PUT can accept an upgrade. Never reset data or resume a suspended app.
  const result = await installations().updateOne(
    { ...key, _id: existing._id, digest: existing.digest, deviceIds: existing.deviceIds },
    { $set: { ...data, deviceIds: body.deviceIds } }
  );
  if (!result.matchedCount) throw conflict();
}

export async function configure(actor: Actor, appId: string, input: unknown, reload: ReloadActor) {
  requireManager(actor);
  const changes = parse(patchBody, input);
  if (changes.deviceIds) await validateGrants(actor, changes.deviceIds);
  const current = await installations().findOne({ ...scopeOf(actor), appId });
  if (!current) throw new ApiError(404, 'App ist nicht installiert.');
  if (changes.enabled && current.package.manifest.backend) {
    if (!verified(current)) throw denied();
    await prepareBackend(current.package.manifest.backend.image);
    await assertCurrent(actor, reload, true);
    await validateGrants(actor, changes.deviceIds ?? current.deviceIds);
  }
  const result = await installations().updateOne({ _id: current._id, digest: current.digest, deviceIds: current.deviceIds, enabled: current.enabled }, { $set: changes });
  if (!result.matchedCount) throw new ApiError(404, 'App ist nicht installiert.');
}

export async function uninstall(actor: Actor, appId: string) {
  requireManager(actor);
  await installations().deleteOne({ ...scopeOf(actor), appId });
}

function verified(record: Installation) {
  try {
    const pkg = parseAppPackage(record.package);
    if (pkg.manifest.sdkVersion === 2 && record.source !== 'github') return null;
    if (record.source === 'github') {
      const { repository, tag, digest, fingerprint } = githubProof.parse(record.github);
      if (digest !== record.digest || !record.publisher || record.appId !== pkg.manifest.id) return null;
      const verified = verifyEnvelope({ ...record.publisher, repository, tag, package: pkg }, repository, tag);
      return verified.github.fingerprint === fingerprint && verified.github.digest === digest ? verified.package : null;
    }
    if (pkg.manifest.id === record.appId && packageDigest(pkg) === record.digest) return pkg;
  } catch {
    // A corrupt or no longer supported record must never reach an app renderer.
  }
  return null;
}

export async function listInstallations(actor: Actor) {
  const records = await installations().find(visibility(actor)).toArray();
  return records.flatMap(record => {
    const pkg = verified(record);
    if (!pkg) return [];
    const permissions: readonly string[] = pkg.manifest.permissions[actor.surface];
    const items = record.enabled && permissions.includes('items.list')
      ? record.items.map(({ id, title, done, revision }) => ({ id, title, done, revision }))
      : [];
    return [{
      installationId: String(record._id), appId: record.appId, package: pkg, items,
      ...(pkg.manifest.sdkVersion === 2 && { digest: record.digest }),
      ...(actor.surface === 'companion' && record.github && { github: record.github }),
      ...(actor.surface === 'companion' && {
        enabled: record.enabled, source: record.source, deviceIds: actor.canManage ? record.deviceIds : [],
      }),
    }];
  });
}

export async function execute(actor: Actor, appId: string, input: unknown) {
  const action = parse(actionBody, input);
  if (actor.surface === 'device' && !action.installationId) throw new ApiError(400, 'Installation fehlt.');
  const key = { ...visibility(actor), appId, enabled: true };
  const record = await installations().findOne(key);
  if (!record || (action.installationId && String(record._id) !== action.installationId)) throw denied();
  const pkg = verified(record);
  const permissions: readonly string[] = pkg?.manifest.permissions[actor.surface] ?? [];
  if (pkg?.[actor.surface].type !== 'checklist' || !permissions.includes(action.action)) throw denied();

  // Repeat grant, installation and package checks in the atomic write predicate.
  const current = { ...key, _id: record._id, digest: record.digest };
  if (action.action === 'items.setDone') {
    if (actor.surface === 'device') throw denied();
    const result = await installations().updateOne(
      { ...current, items: { $elemMatch: { id: action.id, revision: action.expectedRevision } } },
      { $set: { 'items.$.done': action.done }, $inc: { 'items.$.revision': 1 } }
    );
    if (!result.matchedCount) throw conflict();
    return;
  }
  const titles = [action.title, ...(action.additionalTitles ?? [])];
  const receipt = createHash('sha256').update(JSON.stringify([actor.surface, actor.id, action.operationId])).digest('hex');
  const result = await installations().updateOne(
    { ...current, 'items.receipt': { $ne: receipt }, [`items.${maxItems - titles.length}`]: { $exists: false } },
    { $push: { items: { $each: titles.map(title => ({
      id: randomUUID(), title, done: false, revision: 1, receipt,
    })) } } }
  );
  if (result.matchedCount) return;
  const latest = await installations().findOne(current);
  if (!latest) throw denied();
  const previous = latest.items.filter(item => item.receipt === receipt);
  if (previous.length === titles.length && previous.every((item, index) => item.title === titles[index])) return;
  if (previous.length) throw conflict();
  throw new ApiError(409, 'Die Liste ist voll (500 Einträge).');
}

const invocation = z.strictObject({
  installationId: z.string().regex(objectId), digest: hexDigest, payload: z.unknown(),
});

// A frame sends only a payload. Scope, surface, image and state are server-owned.
// Recheck visibility and version on completion, including for read-only results.
export async function invoke(actor: Actor, appId: string, input: unknown, reload: ReloadActor) {
  const request = parse(invocation, input);
  if (!validJson(request.payload, 12 * 1024)) throw new ApiError(400, 'Ungültige App-Anfrage.');
  const key = { ...visibility(actor), appId, enabled: true, digest: request.digest };
  const record = await installations().findOne(key);
  if (!record || String(record._id) !== request.installationId) throw denied();
  const pkg = verified(record);
  const image = pkg?.manifest.backend?.image;
  if (!image || !pkg?.manifest.permissions[actor.surface].includes('backend.invoke')) throw denied();
  const state: unknown = JSON.parse(record.stateJson ?? 'null');
  if (!validJson(state, 16384)) throw denied();
  const response = await runBackend(image, { surface: actor.surface, payload: request.payload, state });
  await assertCurrent(actor, reload, false);
  const current = { ...key, _id: record._id, stateRevision: record.stateRevision ?? { $exists: false } };
  if (response.state === undefined) {
    if (!(await installations().findOne(current, { projection: { _id: 1 } }))) throw conflict();
  } else {
    const changed = await installations().updateOne(current, {
      $set: { stateJson: JSON.stringify(response.state) }, $inc: { stateRevision: 1 },
    });
    if (!changed.matchedCount) throw conflict();
  }
  return { result: response.result };
}
