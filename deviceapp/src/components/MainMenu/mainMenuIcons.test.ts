/// <reference types="node" />

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PACKAGE_ICONS, packageIconId } from "../../apps/builtins.generated";
import { MAIN_MENU_APP_IDS, configuredMainMenuIconStyle } from "./mainMenuApps";

test("old or unknown icon preferences keep the standard menu", () => {
  for (const value of [undefined, null, "", "unknown", {}, true]) {
    assert.equal(configuredMainMenuIconStyle(value), "standard");
  }
  assert.equal(configuredMainMenuIconStyle("familiar"), "familiar");
  assert.equal(configuredMainMenuIconStyle("standard"), "standard");
});

test("only known packages get a local illustration", () => {
  assert.equal(packageIconId("community.einkaufsliste"), "shopping-list");
  assert.equal(packageIconId("official.erzaehlkarten"), "story-cards");
  assert.equal(packageIconId("community.wasserglaeser"), "water");
  for (const id of ["private.unknown", "../radio", "constructor"]) assert.equal(packageIconId(id), null);
});

test("all menu destinations ship identical transparent artwork in device and companion", () => {
  const artwork = new Set<string>();
  for (const appId of [...MAIN_MENU_APP_IDS, ...Object.values(PACKAGE_ICONS), "settings"]) {
    const filename = `menu-icons/familiar-v1/${appId}.png`;
    const device = readFileSync(new URL(`../../../public/${filename}`, import.meta.url));
    const companion = readFileSync(new URL(`../../../../companion/packages/web/public/${filename}`, import.meta.url));
    const key = device.toString("base64");
    assert.ok(!artwork.has(key), `${appId} must have distinct artwork`);
    artwork.add(key);
    assert.deepEqual(device, companion, `${appId} must match the companion preview`);
    assert.equal(device.subarray(1, 4).toString(), "PNG", appId);
    assert.equal(device.readUInt32BE(16), 512, appId);
    assert.equal(device.readUInt32BE(20), 512, appId);
    assert.equal(device[25], 6, `${appId} must have an alpha channel`);
  }
});
