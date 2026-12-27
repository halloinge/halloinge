import { z } from "zod";
import { APP_ID_PATTERN, MAX_APP_ID_LENGTH } from "./id";
export { validMarketplaceId } from "./id";
import { validJson } from "./sandbox/json";

// SDK 1 is data only. SDK 2 uses a separate sandbox and digest-bound API.
const appId = z.string().max(MAX_APP_ID_LENGTH).regex(APP_ID_PATTERN);
const installationId = z.string().regex(/^[a-f0-9]{24}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const invokeSchema = z.strictObject({
  installationId,
  digest,
  payload: z.unknown().refine(value => validJson(value, 12 * 1024)),
});
export const responseSchema = z.strictObject({
  result: z.unknown().refine(value => validJson(value, 16 * 1024)),
});
export type InvokeInput = z.infer<typeof invokeSchema>;
const title = z.string().trim().min(1).max(160).regex(/^[^\p{Cc}]+$/u);

export const addItemSchema = z.strictObject({
  action: z.literal("items.add"),
  installationId,
  title,
  additionalTitles: z.array(title.max(80)).max(23).optional(),
  operationId: z.string().regex(/^[\w.-]{1,100}$/),
});
export type AddItem = z.infer<typeof addItemSchema>;

const label = (max: number) => z.string().min(1).max(max)
  .refine(text => text === text.trim() && !/[<>\p{Cc}\p{Cf}\p{Cs}]/u.test(text));
const card = z.strictObject({ title: label(80), body: label(280) });
const cards = z.strictObject({ type: z.literal("cards"), cards: z.array(card).min(1).max(24) });
const checklist = (companion: boolean) => z.strictObject({
  type: z.literal("checklist"),
  quickAdd: z.array(label(32)).max(6).refine(values => new Set(values).size === values.length),
  freeText: z.literal(true),
  canSetDone: z.literal(companion),
});
const permissions = (...expected: string[]) => z.array(z.string()).length(expected.length)
  .refine(values => expected.every(value => values.includes(value)));
const manifest = z.strictObject({
  id: appId,
  name: label(56),
  version: z.string().regex(/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/),
  sdkVersion: z.literal(1),
  network: z.tuple([]),
});
const item = z.strictObject({ id: z.uuid(), title, done: z.boolean(), revision: z.number().int().positive() });
const source = (length: number) => z.string().max(length).refine(value => !value.includes("\0"));
const frame = z.strictObject({
  type: z.literal("iframe"),
  html: source(32768).refine(text => text.trim().length > 0),
  css: source(16384),
  script: source(65536),
});
const grant = z.array(z.literal("backend.invoke")).max(1);
const framePackage = z.strictObject({
  manifest: manifest.extend({
    id: appId.startsWith("community."),
    sdkVersion: z.literal(2),
    permissions: z.strictObject({ device: grant, companion: grant }),
    backend: z.strictObject({
      image: z.string().max(256).regex(/^ghcr\.io\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)+@sha256:[a-f0-9]{64}$/),
    }).optional(),
  }),
  device: frame,
  companion: frame,
}).refine(pkg => {
  const { backend, permissions } = pkg.manifest;
  return Boolean(backend) === Boolean(permissions.device.length || permissions.companion.length)
    && new TextEncoder().encode(JSON.stringify(pkg)).length <= 256 * 1024;
});
const installation = z.union([
  z.strictObject({ appId, installationId, items: z.array(item).max(0), package: framePackage, digest }),
  z.strictObject({
    appId, installationId, items: z.array(item).max(500),
    package: z.strictObject({
      manifest: manifest.extend({ permissions: z.strictObject({
        device: permissions("items.list", "items.add"),
        companion: permissions("items.list", "items.add", "items.setDone"),
      }) }),
      device: checklist(false), companion: checklist(true),
    }),
  }),
  z.strictObject({
    appId, installationId, items: z.array(item).max(0),
    package: z.strictObject({
      manifest: manifest.extend({ permissions: z.strictObject({ device: permissions(), companion: permissions() }) }),
      device: cards, companion: cards,
    }),
  }),
]).refine(value => value.appId === value.package.manifest.id);

export type DeviceInstallation = z.infer<typeof installation>;
export type FrameInstallation = Extract<DeviceInstallation, { digest: string }>;
export type AppCard = z.infer<typeof card>;

export function deviceInstallations(value: unknown): DeviceInstallation[] {
  const snapshot = z.strictObject({ installations: z.array(z.unknown()) }).safeParse(value);
  if (!snapshot.success) return [];
  const seen = new Set<string>();
  const result: DeviceInstallation[] = [];
  for (const candidate of snapshot.data.installations) {
    const parsed = installation.safeParse(candidate);
    if (!parsed.success || seen.has(parsed.data.appId)) continue;
    seen.add(parsed.data.appId);
    result.push(parsed.data);
  }
  return result;
}
