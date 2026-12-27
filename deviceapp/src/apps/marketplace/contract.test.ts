/// <reference types="node" />
import test from "node:test";
import assert from "node:assert/strict";
import { addItemSchema, deviceInstallations, invokeSchema, responseSchema } from "./contract";

const list = { type: "checklist", freeText: true, canSetDone: false, quickAdd: ["Brot"] };
const checklist = {
  appId: "community.einkaufsliste",
  installationId: "a".repeat(24),
  package: {
    manifest: {
      id: "community.einkaufsliste", name: "Einkaufsliste", sdkVersion: 1, version: "1.0.0",
      network: [] as string[],
      permissions: { device: ["items.list", "items.add"], companion: ["items.list", "items.add", "items.setDone"] },
    },
    device: list,
    companion: { ...list, canSetDone: true },
  },
  items: [{ id: "d3cb5c03-3567-47a6-a2a5-0092ba0173cc", title: "Äpfel", revision: 1, done: true }],
};
const cards = { type: "cards", cards: [{ title: "Musik", body: "Welches Lied magst du gerne?" }] };
const story = {
  appId: "official.erzaehlkarten", installationId: "b".repeat(24),
  package: {
    manifest: { ...checklist.package.manifest, id: "official.erzaehlkarten", name: "Erzählkarten",
      permissions: { device: [], companion: [] } },
    device: cards, companion: cards,
  },
  items: [],
};

test("only installed and independently valid app packages render", () => {
  assert.deepEqual(deviceInstallations({ installations: [story, null, checklist, story] }), [story, checklist]);
  assert.deepEqual(deviceInstallations({ installations: null }), []);
  assert.deepEqual(deviceInstallations({ installations: [{ ...story, items: checklist.items }] }), []);
  assert.deepEqual(deviceInstallations({ installations: [{ ...story, package: {
    ...story.package, device: { ...cards, cards: [] },
  } }] }), []);
});

test("invalid identity, privileges, executable content and unsupported versions fail closed", () => {
  for (const change of [
    (item: typeof checklist) => { item.appId = "community.other"; },
    (item: typeof checklist) => { item.installationId = ""; },
    (item: typeof checklist) => { item.package.manifest.sdkVersion = 2; },
    (item: typeof checklist) => { item.package.manifest.network.push("https://example.org"); },
    (item: typeof checklist) => { item.package.manifest.permissions.device.push("items.setDone"); },
    (item: typeof checklist) => { item.package.device.canSetDone = true; },
    (item: typeof checklist) => { item.package.device.quickAdd = ["<img>"]; },
    (item: typeof checklist) => { Object.assign(item.package, { script: "run" }); },
  ]) {
    const value = structuredClone(checklist);
    change(value);
    assert.deepEqual(deviceInstallations({ installations: [value] }), []);
  }
});

const frame = { type: "iframe", html: "<button data-action='count'>Zählen</button>", css: "", script: "" };
const interactive = {
  appId: "community.counter", installationId: "c".repeat(24), digest: "d".repeat(64), items: [],
  package: {
    manifest: {
      id: "community.counter", name: "Zähler", version: "1.2.0", sdkVersion: 2, network: [],
      permissions: { device: [] as string[], companion: ["backend.invoke"] },
      backend: { image: "ghcr.io/fixture/counter@sha256:" + "a".repeat(64) },
    },
    device: frame, companion: { ...frame },
  },
};

test("SDK 2 frames require a coherent digest, views, backend and surface-specific grant", () => {
  const snapshot = (app: unknown) => deviceInstallations({ installations: [app] });
  assert.deepEqual(snapshot(interactive), [interactive]);
  const local = structuredClone(interactive);
  local.package.manifest.permissions.companion = [];
  Reflect.deleteProperty(local.package.manifest, "backend");
  assert.deepEqual(snapshot(local), [local]);
  for (const change of [
    (item: typeof interactive) => { item.digest = ""; },
    (item: typeof interactive) => { item.appId = item.package.manifest.id = "official.counter"; },
    (item: typeof interactive) => { item.package.manifest.sdkVersion = 1; },
    (item: typeof interactive) => { item.package.manifest.permissions.device = ["items.add"]; },
    (item: typeof interactive) => { item.package.manifest.permissions.companion = []; },
    (item: typeof interactive) => { item.package.manifest.backend.image = "ghcr.io/fixture/counter:latest"; },
    (item: typeof interactive) => { Reflect.deleteProperty(item.package.manifest, "backend"); },
    (item: typeof interactive) => { item.package.device.type = "cards"; },
    (item: typeof interactive) => { item.package.companion.css = "x".repeat(16385); },
    (item: typeof interactive) => { item.package.device.script = "\0"; },
    (item: typeof interactive) => { item.package.device.html = " "; },
    (item: typeof interactive) => { Object.assign(item.package.device, { src: "external" }); },
  ]) {
    const value = structuredClone(interactive);
    change(value);
    assert.deepEqual(snapshot(value), []);
  }
});

test("the invocation channel carries one bounded JSON value and no identity or app credentials", () => {
  const { installationId, digest } = interactive;
  const input = { installationId, digest, payload: { count: 1, data: [null, true] } };
  assert.equal(invokeSchema.safeParse(input).success, true);
  for (const change of [
    { payload: undefined }, { digest: undefined }, { installationId: "" }, { token: "extra" },
    { payload: "ä".repeat(6200) }, { payload: { nested: [{ "bad.key": 0 }] } }, { payload: { constructor: "no" } },
    { payload: JSON.parse("[".repeat(18) + "0" + "]".repeat(18)) },
  ]) assert.equal(invokeSchema.safeParse({ ...input, ...change }).success, false);
  assert.equal(responseSchema.safeParse({ result: null }).success, true);
  assert.equal(responseSchema.safeParse({ result: {}, state: {} }).success, false);
  assert.equal(responseSchema.safeParse({ result: "x".repeat(16385) }).success, false);
});

test("allows a bounded recipe basket only for a specific installation", () => {
  const add = { action: "items.add", title: "Milch", additionalTitles: ["Zimt", "Mehl"],
    operationId: "one", installationId: checklist.installationId };
  assert.deepEqual(addItemSchema.parse(add), add);
  assert.equal(addItemSchema.safeParse({ ...add, installationId: undefined }).success, false);
  assert.equal(addItemSchema.safeParse({ ...add, additionalTitles: Array(24).fill("a") }).success, false);
  assert.equal(addItemSchema.safeParse({ ...add, additionalTitles: [" "] }).success, false);
});
