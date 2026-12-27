import { expect, test } from "vitest";
import { apps, appGroups } from "../../src/components/SettingsApps/registry";
import { BUILTIN_SETTINGS, MAIN_MENU_APP_IDS } from "../../src/components/SettingsApps/builtins.generated";
import { createAppSearchIndex, searchApps } from "../../src/components/SettingsApps/appSearch";
import {
  newerVersion,
  resolveImport,
  validPackage,
  validRelease,
  validFramePackage,
} from "../../src/components/SettingsApps/components/Marketplace/package";
import { cardApp, listApp, signedRelease } from "../marketplaceFixtures";

test("the 40 settings pages and store are unique and every device app has a real settings target", () => {
  const ids = apps.map((app) => app.id);
  expect(ids).toHaveLength(41);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of MAIN_MENU_APP_IDS) expect(ids).toContain(BUILTIN_SETTINGS[id]);
  for (const app of apps) {
    expect(appGroups.some((group) => group.id === app.group)).toBe(true);
    expect(app.Panel).toBeDefined();
    expect(app.features.length).toBeGreaterThan(0);
  }
  expect(searchApps(createAppSearchIndex(apps), "Einkaufsliste")[0].id).toBe("marketplace");
});

test("accepts only typed text views and their precise permissions", () => {
  for (const pkg of [listApp, cardApp]) expect(validPackage(pkg)).toBe(true);
  for (const value of [
    null,
    {},
    { ...listApp, script: "" },
    { ...listApp, companion: listApp.device },
    { ...listApp, device: cardApp.device },
    { ...listApp, manifest: { ...listApp.manifest, permissions: cardApp.manifest.permissions } },
    { ...cardApp, manifest: { ...cardApp.manifest, network: ["https://example.invalid"] } },
    { ...cardApp, device: { type: "cards", cards: [{ title: "Test", body: "<img>" }] } },
    { ...cardApp, device: { type: "cards", cards: [] } },
    { ...listApp, device: { ...listApp.device, quickAdd: ["x", "x"] } },
    { ...listApp, manifest: { ...listApp.manifest, id: "private/../../admin" } },
  ])
    expect(validPackage(value)).toBe(false);
});

test("reserves badges for the actual catalog entries", () => {
  const catalog = [listApp, cardApp];
  expect(resolveImport(structuredClone(listApp), catalog)).toBe(listApp);
  expect(() => resolveImport({ ...listApp, device: { ...listApp.device, quickAdd: [] } }, catalog)).toThrow();
  expect(() => resolveImport(cardApp, [])).toThrow();
  const custom = { ...cardApp, manifest: { ...cardApp.manifest, id: "community.karten" } };
  expect(resolveImport(custom, catalog)).toBe(custom);
});

test("detects upgrades by numeric version", () => {
  expect(newerVersion("1.10.0", "1.9.9")).toBe(true);
  expect(newerVersion("1.2.0", "1.2.0")).toBe(false);
  expect(newerVersion("1.2.3", "2.0.0")).toBe(false);
});

test("accepts signed release responses for data and iframe apps but never imports frames as files", () => {
  expect(validRelease(signedRelease)).toBe(true);
  expect(validRelease({ ...signedRelease, package: listApp })).toBe(true);
  expect(validPackage(signedRelease.package)).toBe(false);
  expect(() => resolveImport(signedRelease.package, [])).toThrow(/GitHub/);
  const github = signedRelease.github;
  for (const change of [
    { digest: "123" },
    { fingerprint: "" },
    { tag: "v1.0.1" },
    { repository: "ftp://example.org" },
  ]) {
    expect(validRelease({ ...signedRelease, github: { ...github, ...change } })).toBe(false);
  }
  expect(validRelease({ ...signedRelease, backendAvailable: "yes" })).toBe(false);
});

test("rejects unknown frame capabilities and movable backend references", () => {
  const pkg = signedRelease.package;
  const { manifest } = pkg;
  expect(validFramePackage(pkg)).toBe(true);
  for (const change of [
    { permissions: { device: ["items.list"], companion: ["backend.invoke"] } },
    { network: ["*"] },
    { permissions: { device: [], companion: [] } },
    { id: "official.fake" },
    { backend: { image: "ghcr.io/beispiel/zaehler:latest" } },
    { backend: { image: "example.org/name/project@sha256:" + "a".repeat(64) } },
    { backend: { image: "ghcr.io/name/project@sha256:" + "a".repeat(64), volumes: [] } },
  ])
    expect(validFramePackage({ ...pkg, manifest: { ...manifest, ...change } })).toBe(false);
  const frontend = { ...manifest, permissions: { device: [], companion: [] } };
  delete (frontend as { backend?: unknown }).backend;
  expect(validFramePackage({ ...pkg, manifest: frontend })).toBe(true);
  expect(validFramePackage({ ...pkg, manifest: { ...frontend, permissions: manifest.permissions } })).toBe(
    false
  );
  for (const change of [
    { html: "" },
    { css: "\0" },
    { script: "a".repeat(65537) },
    { scriptUrl: "https://example.org" },
  ]) {
    expect(validFramePackage({ ...pkg, device: { ...pkg.device, ...change } })).toBe(false);
  }
});
