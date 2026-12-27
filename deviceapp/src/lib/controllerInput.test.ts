import assert from "node:assert/strict";
import test from "node:test";
import {
  configuredControllerSettings,
  controllerControlForKeyValues,
  controllerControlsForGamepadState,
  isDeviceControllerControl,
  shortcutForControllerAction,
} from "./controllerInput";

test("recognizes standard media and volume keys from HID input devices", () => {
  assert.equal(
    controllerControlForKeyValues("MediaTrackPrevious", "MediaTrackPrevious"),
    "topLeft",
  );
  assert.equal(
    controllerControlForKeyValues("MediaTrackNext", "MediaTrackNext"),
    "topRight",
  );
  assert.equal(
    controllerControlForKeyValues("AudioVolumeUp", "AudioVolumeUp"),
    "rotateClockwise",
  );
  assert.equal(
    controllerControlForKeyValues("AudioVolumeDown", "AudioVolumeDown"),
    "rotateCounterClockwise",
  );
  assert.equal(
    controllerControlForKeyValues("AudioVolumeMute", "AudioVolumeMute"),
    "knobPress",
  );
  assert.equal(controllerControlForKeyValues("F13", "F13"), "topLeft");
  assert.equal(controllerControlForKeyValues("F17", "F17"), "knobPress");
  assert.equal(isDeviceControllerControl("knobPress"), true);
  assert.equal(isDeviceControllerControl("unknown"), false);
});

test("maps common buttons, directional pads and sticks from standard gamepads", () => {
  const buttons = Array.from({ length: 16 }, () => ({
    pressed: false,
    value: 0,
  }));
  buttons[0] = { pressed: true, value: 1 };
  buttons[14] = { pressed: true, value: 1 };

  assert.deepEqual(controllerControlsForGamepadState(buttons, [0, 0]), [
    "topRight",
    "rotateCounterClockwise",
  ]);
  assert.deepEqual(controllerControlsForGamepadState([], [0.8, 0]), [
    "rotateClockwise",
  ]);
  assert.deepEqual(controllerControlsForGamepadState([], [0, -0.8]), [
    "rotateCounterClockwise",
  ]);
  assert.deepEqual(controllerControlsForGamepadState([], [0.4, -0.4]), []);
});

test("normalizes platform aliases and configured actions", () => {
  assert.equal(configuredControllerSettings(null).enabled, false);
  assert.equal(configuredControllerSettings({}).enabled, false);
  assert.equal(configuredControllerSettings({ enabled: true }).enabled, true);
  assert.equal(
    configuredControllerSettings(null).bindings.topLeft,
    "assistant",
  );
  assert.equal(
    controllerControlForKeyValues("", "Volume_Up"),
    "rotateClockwise",
  );
  assert.deepEqual(configuredControllerSettings({
    enabled: true,
    bindings: {
      topLeft: "none",
      topRight: "back",
      rotateClockwise: "previous",
      rotateCounterClockwise: "next",
    },
  }).bindings, {
    topLeft: "none",
    topRight: "back",
    rotateClockwise: "previous",
    rotateCounterClockwise: "next",
    knobPress: "back",
  });
  assert.deepEqual(shortcutForControllerAction("select"), {
    key: "Enter",
    code: "Enter",
  });
  assert.deepEqual(shortcutForControllerAction("back"), {
    key: "Escape",
    code: "Escape",
  });
  assert.deepEqual(shortcutForControllerAction("assistant"), {
    key: "b",
    code: "KeyB",
  });
  assert.equal(shortcutForControllerAction("none"), null);
});

test("keyboard and external controller use the same four navigation actions", async () => {
  const { deviceKey, shortcutForKey } = await import("./deviceKeyboard");
  for (const [action, key] of [
    ["back", "Escape"], ["previous", "ArrowLeft"], ["next", "ArrowRight"], ["enter", "Enter"],
  ] as const) {
    assert.equal(shortcutForKey(action), key);
    assert.equal(deviceKey(key), action);
    const input = action === "enter" ? "select" : action;
    assert.equal(deviceKey(shortcutForControllerAction(input)!.key), action);
  }
  for (const key of ["Menu", "ContextMenu", "BrowserBack"]) assert.equal(deviceKey(key), "back");
  assert.equal(deviceKey("Select"), "enter");
  for (const key of ["Tab", "ArrowUp", "b", "Backspace", " "]) assert.equal(deviceKey(key), undefined);
});

test("arrow navigation stays inside the visible choices and never wraps", async () => {
  const { selectionIndex } = await import("./deviceKeyboard");
  assert.equal(selectionIndex(0, 4, "previous"), 0);
  assert.equal(selectionIndex(0, 4, "next"), 1);
  assert.equal(selectionIndex(2, 4, "previous"), 1);
  assert.equal(selectionIndex(3, 4, "next"), 3);
  assert.equal(selectionIndex(0, 1, "next"), 0);
  assert.equal(selectionIndex(4, 2, "previous"), 1);
});

test("selection reading is optional and uses the same shortcut on a configured controller", async () => {
  const { configuredDeviceUiSettings } = await import("./deviceUi");
  const { localGermanVoice } = await import("./selectionSpeech");
  const state = configuredControllerSettings({ bindings: { topLeft: "readSelection" } });
  assert.equal(shortcutForControllerAction(state.bindings.topLeft)?.key, "F2");
  assert.equal(configuredDeviceUiSettings({ textSize: "large" }).textSize, "large");
  assert.equal(configuredDeviceUiSettings({ textSize: "tiny" }).textSize, undefined);
  assert.equal(configuredDeviceUiSettings({ announceSelection: true }).announceSelection, true);
  assert.equal(configuredDeviceUiSettings({ announceSelection: "true" }).announceSelection, undefined);
  const remote = { lang: "de-DE", localService: false };
  const german = { lang: "de-AT", localService: true };
  const english = { lang: "en", localService: true };
  assert.equal(localGermanVoice([remote, english, german]), german);
  assert.equal(localGermanVoice([remote, english]), undefined);
});
