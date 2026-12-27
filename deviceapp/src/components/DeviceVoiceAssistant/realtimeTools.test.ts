import automationCommands from "../../../electron/controlCommands.json";
import { spotifyStatus } from "./deviceStatus";
import assert from "node:assert/strict";
import test from "node:test";
import {
  createDeviceAssistantRealtimeTools,
  parseDeviceAssistantToolCall,
} from "./realtimeTools";

const dynamicStation = {
  id: "960e57c5-0601-11e8-ae97-52543be04c81",
  name: "Radio Leipzig",
};

test("radio tools use the currently synchronized station allowlist", () => {
  const tools = createDeviceAssistantRealtimeTools([], [dynamicStation]);
  const startRadio = tools.find((tool) => tool.name === "start_radio");
  const parameters = startRadio?.parameters as
    | { properties: { station_id: { enum: string[] } } }
    | undefined;
  assert.deepEqual(
    parameters?.properties.station_id.enum,
    [dynamicStation.id],
  );

  assert.deepEqual(
    parseDeviceAssistantToolCall(
      "start_radio",
      { station_id: dynamicStation.id },
      [],
      [dynamicStation.id],
    ),
    {
      name: "start_radio",
      arguments: { station_id: dynamicStation.id },
    },
  );
});

test("radio tools reject a station outside the synchronized allowlist", () => {
  assert.throws(
    () =>
      parseDeviceAssistantToolCall(
        "start_radio",
        { station_id: "deutschlandfunk" },
        [],
        [dynamicStation.id],
      ),
    /nicht freigegeben/,
  );
});

test("painting is an allowlisted navigation target", () => {
  assert.deepEqual(parseDeviceAssistantToolCall("navigate_to_view", { view: "painting" }), {
    name: "navigate_to_view",
    arguments: { view: "painting" },
  });
});

test("music making is an allowlisted navigation target", () => {
  assert.deepEqual(
    parseDeviceAssistantToolCall("navigate_to_view", { view: "music_making" }),
    {
      name: "navigate_to_view",
      arguments: { view: "music_making" },
    },
  );
});

test("navigation tools expose only views available on this device", () => {
  const tools = createDeviceAssistantRealtimeTools(
    [],
    [],
    ["home", "main_menu", "news", "word_guess"],
  );
  const navigate = tools.find((tool) => tool.name === "navigate_to_view");
  const parameters = navigate?.parameters as
    | { properties: { view: { enum: string[] } } }
    | undefined;

  assert.deepEqual(parameters?.properties.view.enum, [
    "home",
    "main_menu",
    "news",
    "word_guess",
  ]);
});

test("navigation parser rejects a known view unavailable on this device", () => {
  assert.throws(
    () =>
      parseDeviceAssistantToolCall(
        "navigate_to_view",
        { view: "spotify" },
        [],
        [],
        ["home", "main_menu"],
      ),
    /nicht freigegeben/,
  );
});

test("current-app navigation distinguishes pages from individual items", () => {
  assert.deepEqual(
    parseDeviceAssistantToolCall("control_current_app", {
      action: "next_page",
    }),
    {
      name: "control_current_app",
      arguments: { action: "next_page" },
    },
  );
  assert.deepEqual(
    parseDeviceAssistantToolCall("control_current_app", {
      action: "previous",
    }),
    {
      name: "control_current_app",
      arguments: { action: "previous" },
    },
  );
  assert.throws(
    () =>
      parseDeviceAssistantToolCall("control_current_app", {
        action: "page_down",
      }),
    /next_page/,
  );
});

test("automation and voice reject malformed arguments and invalid volume", () => {
  for (const args of ["{", { unexpected: true }, [], null]) {
    assert.throws(() => parseDeviceAssistantToolCall("stop_radio", args));
  }
  for (const args of [
    { mode: "set", percent: -1 },
    { mode: "set", percent: 101 },
    { mode: "set", percent: "40" },
    { mode: "set", percent: 40, extra: true },
    { mode: "mute", percent: 40 },
    { mode: "execute", percent: null },
  ]) {
    assert.throws(() => parseDeviceAssistantToolCall("set_global_volume", args));
  }
  assert.deepEqual(parseDeviceAssistantToolCall("set_global_volume", { mode: "set", percent: 40 }), {
    name: "set_global_volume", arguments: { mode: "set", percent: 40 },
  });
});

test("new shared tools have strict schemas and validate runtime input", () => {
  for (const name of ["get_device_status", "set_screen_brightness", "control_spotify"]) {
    const tool = createDeviceAssistantRealtimeTools([]).find(tool => tool.name === name);
    assert.ok(tool);
    assert.equal(tool.parameters.additionalProperties, false);
    assert.deepEqual(tool.parameters.required, Object.keys(tool.parameters.properties));
  }
  assert.deepEqual(parseDeviceAssistantToolCall("get_device_status", {}), { name: "get_device_status", arguments: {} });
  for (const percent of [0, 40, 100]) {
    assert.deepEqual(parseDeviceAssistantToolCall("set_screen_brightness", { percent }), { name: "set_screen_brightness", arguments: { percent } });
  }
  for (const args of [{ percent: -1 }, { percent: 101 }, { percent: "40" }, { percent: 40, extra: true }, {}]) {
    assert.throws(() => parseDeviceAssistantToolCall("set_screen_brightness", args));
  }
  for (const action of ["pause", "resume", "next", "previous"]) {
    assert.deepEqual(parseDeviceAssistantToolCall("control_spotify", { action }), { name: "control_spotify", arguments: { action } });
  }
  for (const args of [{ action: "toggle" }, { action: 1 }, { action: "pause", extra: 1 }, {}, "{"]) {
    assert.throws(() => parseDeviceAssistantToolCall("control_spotify", args));
  }
  assert.throws(() => parseDeviceAssistantToolCall("get_device_status", { extra: true }));
});


test("every shared API command uses an existing voice tool schema", () => {
  const names = createDeviceAssistantRealtimeTools([]).map(tool => tool.name);
  for (const command of automationCommands) assert.ok(names.includes(command as typeof names[number]), command);
});

test("Spotify projection distinguishes selected paused media, playing and unavailable", () => {
  const playback = { playlistId: "private-id", trackName: "Musik", artistName: "Interpret", artworkUrl: "private-url", durationMs: 1000, positionMs: 200, paused: true };
  assert.deepEqual(spotifyStatus(playback, true), { available: true, playbackState: "paused", title: "Musik", artist: "Interpret" });
  assert.equal(spotifyStatus({ ...playback, paused: false }, true).playbackState, "playing");
  assert.equal(spotifyStatus(playback, false).playbackState, "unavailable");
  assert.equal(spotifyStatus({ ...playback, trackName: null }, true).playbackState, "idle");
});
