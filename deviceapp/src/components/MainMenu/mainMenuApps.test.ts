/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { parseDeviceAssistantToolCall } from "../DeviceVoiceAssistant/realtimeTools";
import {
  navigationTarget,
  shouldEndAssistantSessionForView,
  viewFromPathname,
} from "../DeviceVoiceAssistant";
import {
  configuredMainMenuItems,
  enabledMainMenuItems,
  MAIN_MENU_APP_IDS,
  MAIN_MENU_APP_VOICE_VIEWS,
} from "./mainMenuApps";

test("preserves configured main-menu order and visibility", () => {
  const items = configuredMainMenuItems([
    { appId: "call", enabled: true },
    { appId: "weather", enabled: false },
    { appId: "assistant", enabled: true },
  ]);

  assert.deepEqual(items.slice(0, 3), [
    { appId: "call", enabled: true },
    { appId: "weather", enabled: false },
    { appId: "assistant", enabled: true },
  ]);
  assert.deepEqual(
    items
      .filter(({ enabled }) => enabled)
      .map(({ appId }) => appId)
      .slice(0, 2),
    ["call", "assistant"],
  );
});

test("ignores duplicate or unknown apps and appends new defaults", () => {
  const items = configuredMainMenuItems([
    { appId: "clock", enabled: false },
    { appId: "clock", enabled: true },
    { appId: "not-an-app", enabled: true },
  ]);

  assert.deepEqual(items[0], { appId: "clock", enabled: false });
  assert.equal(items.filter(({ appId }) => appId === "clock").length, 1);
  assert.equal(items.length, MAIN_MENU_APP_IDS.length);
  assert.deepEqual(items.find(({ appId }) => appId === "home-assistant"), {
    appId: "home-assistant",
    enabled: false,
  });
  assert.deepEqual(
    ["providers", "activation", "movement", "biography", "painting", "picture-quiz", "word-guess", "sudoku"].map((appId) =>
      items.find((item) => item.appId === appId),
    ),
    [
      { appId: "providers", enabled: false },
      { appId: "activation", enabled: false },
      { appId: "movement", enabled: false },
      { appId: "biography", enabled: false },
      { appId: "painting", enabled: false },
      { appId: "picture-quiz", enabled: false },
      { appId: "word-guess", enabled: false },
      { appId: "sudoku", enabled: false },
    ],
  );
});

test("every main-menu app has a working voice navigation target", () => {
  assert.deepEqual(Object.keys(MAIN_MENU_APP_VOICE_VIEWS), [
    ...MAIN_MENU_APP_IDS,
  ]);

  for (const appId of MAIN_MENU_APP_IDS) {
    const viewId = MAIN_MENU_APP_VOICE_VIEWS[appId];
    const target = navigationTarget(viewId);
    assert.match(target.path, /^\/menu(?:\/|$)/);
    assert.equal(viewFromPathname(target.path).id, viewId);
  }
});

test("movement and gait have independent visibility and voice destinations", () => {
  for (const enabledApp of ["movement", "gait"] as const) {
    const disabledApp = enabledApp === "movement" ? "gait" : "movement";
    const items = configuredMainMenuItems([
      { appId: enabledApp, enabled: true },
      { appId: disabledApp, enabled: false },
    ]);
    const views = items
      .filter((item) => item.enabled)
      .map((item) => MAIN_MENU_APP_VOICE_VIEWS[item.appId]);
    assert.ok(views.includes(enabledApp));
    assert.ok(!views.includes(disabledApp));
    assert.equal(navigationTarget(enabledApp).path, `/menu/${enabledApp}`);
    assert.equal(
      parseDeviceAssistantToolCall(
        "navigate_to_view", { view: enabledApp }, [], [], views,
      ).name,
      "navigate_to_view",
    );
    assert.throws(
      () => parseDeviceAssistantToolCall(
        "navigate_to_view", { view: disabledApp }, [], [], views,
      ),
      /nicht freigegeben/,
    );
  }
  assert.equal(viewFromPathname("/menu/movement/coach").id, "movement");
  assert.equal(viewFromPathname("/menu/movement/gait").id, "gait");
});

test("camera and native destinations end voice capture before opening", () => {
  for (const view of [
    "scenarios",
    "photo_hunt",
    "whatsapp",
    "medication_intake",
    "fall_detection",
  ] as const) {
    assert.equal(shouldEndAssistantSessionForView(view), true);
  }

  for (const view of ["weather", "photos", "sudoku", "movement", "gait"] as const) {
    assert.equal(shouldEndAssistantSessionForView(view), false);
  }
});

test("local Home Assistant defaults never override an explicit disabled setting", () => {
  const items = [{ appId: "home-assistant", enabled: false }];
  assert.equal(configuredMainMenuItems(items).find(item => item.appId === "home-assistant")?.enabled, false);
  assert.equal(configuredMainMenuItems(items).find(item => item.appId === "home-assistant")?.enabled, false);
  assert.equal(configuredMainMenuItems([]).find(item => item.appId === "home-assistant")?.enabled, false);
  assert.equal(items[0].enabled, false);
});


test("native apps and medication preparation respect saved visibility and order", () => {
  const items = MAIN_MENU_APP_IDS.map(appId => ({ appId, enabled: false }));
  const capabilities = { whatsapp: true, homeAssistant: true };
  assert.deepEqual(enabledMainMenuItems(items, capabilities), []);
  const selected = [
    { appId: "whatsapp", enabled: true },
    { appId: "medication-station", enabled: true },
    ...items.filter(item => !["whatsapp", "medication-station"].includes(item.appId)),
  ];
  assert.deepEqual(enabledMainMenuItems(selected, capabilities).map(item => item.appId),
    ["whatsapp", "medication-station"]);
  assert.deepEqual(enabledMainMenuItems(selected).map(item => item.appId), ["medication-station"]);
  assert.equal(enabledMainMenuItems(undefined).some(item => item.appId === "whatsapp"), false);
  assert.equal(enabledMainMenuItems(undefined, capabilities).some(item => item.appId === "whatsapp"), false);
});


test("new devices start with exactly the eight requested apps even on native kiosks", () => {
  assert.deepEqual(enabledMainMenuItems(undefined, { whatsapp: true, homeAssistant: true }).map(item => item.appId),
    ["weather", "radio", "music-making", "photos", "call", "youtube", "news", "guide"]);
  const existing = MAIN_MENU_APP_IDS.map(appId => ({ appId, enabled: appId !== "guide" }));
  assert.deepEqual(configuredMainMenuItems(existing), existing);
  const legacy = existing.filter(item => item.appId !== "guide");
  assert.equal(configuredMainMenuItems(legacy).find(item => item.appId === "guide")?.enabled, false);
});
