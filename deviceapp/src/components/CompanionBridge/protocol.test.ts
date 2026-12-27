/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  companionSocketUrlWithCredentials,
  CompanionProtocolError,
  desiredStateToCommands,
  normalizeCompanionCommand,
  parseCompanionInboundMessage,
  resolveCompanionSyncSocketUrl,
  resolveCompanionSocketUrl,
} from "./protocol";

test("accepts camera selection and reset, rejecting invalid payloads", () => {
  assert.deepEqual(normalizeCompanionCommand({ id: "list", type: "camera.list" }), { id: "list", type: "camera.list" });
  for (const deviceId of ["usb-camera", null]) {
    assert.deepEqual(normalizeCompanionCommand({ id: "select", type: "camera.select", payload: { deviceId } }), {
      id: "select", type: "camera.select", deviceId,
    });
  }
  for (const payload of [undefined, {}, { deviceId: "" }, { deviceId: " " }, { deviceId: 42 }, { deviceId: "x".repeat(257) }]) {
    assert.throws(() => normalizeCompanionCommand({ id: "bad", type: "camera.select", payload }), CompanionProtocolError);
  }
  assert.throws(() => normalizeCompanionCommand({ id: "bad", type: "camera.list", payload: { unexpected: true } }), CompanionProtocolError);
});

test("resolves relative and HTTP companion URLs as WebSockets", () => {
  assert.equal(
    resolveCompanionSocketUrl("/device-control", "https://device.example/menu"),
    "wss://device.example/device-control",
  );
  assert.equal(
    resolveCompanionSocketUrl("http://127.0.0.1:5002/ws", "http://device/"),
    "ws://127.0.0.1:5002/ws",
  );
  assert.equal(
    resolveCompanionSocketUrl("file:///tmp/socket", "https://device.example/"),
    null,
  );
  assert.equal(
    companionSocketUrlWithCredentials({
      configuredUrl: "/device-control?deployment=local",
      browserLocation: "https://device.example/menu",
      deviceId: "avatar mediki/1",
      token: "abc+123",
    }),
    "wss://device.example/device-control?deployment=local&deviceId=avatar+mediki%2F1",
  );
  assert.equal(
    companionSocketUrlWithCredentials({
      configuredUrl: "/device-control",
      browserLocation: "https://device.example/menu",
      deviceId: "avatar-1",
      token: "",
    }),
    null,
  );
  assert.equal(
    resolveCompanionSyncSocketUrl({
      configuredUrl: "",
      companionApiUrl: "https://api.example/v1/",
      browserLocation: "https://device.example/menu",
    }),
    "wss://api.example/v1/companion/ws/sync",
  );
  assert.equal(
    resolveCompanionSyncSocketUrl({
      configuredUrl: "",
      companionApiUrl: "https://api.example",
      browserLocation: "https://device.example/menu",
    }),
    "wss://api.example/v1/companion/ws/sync",
  );
});

test("parses welcome and command envelopes", () => {
  assert.deepEqual(parseCompanionInboundMessage('{"type":"state.request"}'), {
    type: "state.request",
  });
  assert.deepEqual(
    parseCompanionInboundMessage(
      JSON.stringify({
        type: "settings.changed",
        patientId: "patient-1",
        changedAt: "2026-07-23T10:30:00.000Z",
        desiredState: {
          weather: { location: "Leipzig" },
          spotify: {
            playlists: [
              { playlistId: "37i9dQZF1DXaIrEwuQ3hyy", name: "Mix" },
            ],
          },
          youtube: {
            playlists: [{ playlistId: "PL1234567890", name: "Videos" }],
          },
        },
      }),
    ),
    {
      type: "settings.changed",
      patientId: "patient-1",
      changedAt: "2026-07-23T10:30:00.000Z",
      desiredState: {
        weather: { location: "Leipzig" },
        spotify: {
          playlists: [
            { playlistId: "37i9dQZF1DXaIrEwuQ3hyy", name: "Mix" },
          ],
        },
        youtube: {
          playlists: [{ playlistId: "PL1234567890", name: "Videos" }],
        },
      },
    },
  );
  assert.deepEqual(
    parseCompanionInboundMessage(
      JSON.stringify({ type: "welcome", desiredState: { muted: true } }),
    ),
    { type: "welcome", desiredState: { muted: true } },
  );
  assert.deepEqual(
    parseCompanionInboundMessage(
      JSON.stringify({
        type: "command",
        command: {
          id: "command-1",
          type: "radio.play",
          payload: { stationId: "wdr-2" },
        },
      }),
    ),
    {
      type: "command",
      command: {
        id: "command-1",
        type: "radio.play",
        payload: { stationId: "wdr-2" },
      },
    },
  );
  assert.throws(
    () =>
      parseCompanionInboundMessage(
        JSON.stringify({
          type: "settings.changed",
          patientId: "patient-1",
          desiredState: [],
        }),
      ),
    CompanionProtocolError,
  );
});

test("normalizes safe command payloads", () => {
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "volume",
      type: "volume.set",
      payload: { volumePercent: 42.4 },
    }),
    { id: "volume", type: "volume.set", percent: 42 },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "brightness",
      type: "brightness.set",
      payload: { brightnessPercent: 67.6 },
    }),
    { id: "brightness", type: "brightness.set", percent: 68 },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "scan-audio",
      type: "audio.output.scan",
    }),
    { id: "scan-audio", type: "audio.output.scan" },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "select-speaker",
      type: "audio.output.select",
      payload: { address: "aa:bb:cc:dd:ee:ff" },
    }),
    {
      id: "select-speaker",
      type: "audio.output.select",
      target: "AA:BB:CC:DD:EE:FF",
    },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "select-internal",
      type: "audio.output.select",
      payload: { target: "internal" },
    }),
    {
      id: "select-internal",
      type: "audio.output.select",
      target: "internal",
    },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "settings",
      type: "settings.patch",
      payload: {
        patch: {
          lowPerformanceMode: true,
          vadSilenceDurationMs: 1251,
          realtimeVoice: "cedar",
        },
      },
    }),
    {
      id: "settings",
      type: "settings.patch",
      patch: {
        lowPerformanceMode: true,
        vadSilenceDurationMs: 1300,
        realtimeVoice: "cedar",
      },
    },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "navigate",
      type: "navigation.open",
      payload: { view: "settings", section: "wifi" },
    }),
    { id: "navigate", type: "navigation.open", path: "/settings/wifi" },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "whatsapp",
      type: "navigation.open",
      payload: { view: "whatsapp" },
    }),
    { id: "whatsapp", type: "navigation.open", path: "/menu/whatsapp" },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "blank",
      type: "screen.blank",
    }),
    { id: "blank", type: "screen.blank" },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "maintenance",
      type: "maintenance.open",
      payload: { durationMinutes: 10 },
    }),
    {
      id: "maintenance",
      type: "maintenance.open",
      durationMinutes: 10,
    },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "prompt",
      type: "basePrompt.update",
      payload: { basePrompt: "Bitte kurz antworten." },
    }),
    {
      id: "prompt",
      type: "basePrompt.update",
      prompt: "Bitte kurz antworten.",
    },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "scenario",
      type: "scenario.start",
      payload: { scenarioId: "scenario7", delayed: true },
    }),
    {
      id: "scenario",
      type: "scenario.start",
      scenarioId: "scenario7",
      delayed: true,
    },
  );
  assert.deepEqual(
    normalizeCompanionCommand({
      id: "confirm-intake",
      type: "scenario.intake.confirm",
    }),
    {
      id: "confirm-intake",
      type: "scenario.intake.confirm",
    },
  );
});

test("rejects unsafe settings and navigation payloads", () => {
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "select-speaker",
        type: "audio.output.select",
        payload: { address: "speaker; shutdown" },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "scan-audio",
        type: "audio.output.scan",
        payload: { command: "anything" },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "brightness",
        type: "brightness.set",
        payload: { percent: 101 },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "settings",
        type: "settings.patch",
        payload: { arbitraryCode: "alert(1)" },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "voice",
        type: "settings.patch",
        payload: { realtimeVoice: "unsupported" },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "blank",
        type: "screen.blank",
        payload: { path: "/settings" },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "navigate",
        type: "navigation.open",
        payload: { path: "https://example.com" },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "scenario",
        type: "scenario.start",
        payload: { scenarioId: "../../settings", delayed: false },
      }),
    CompanionProtocolError,
  );
  assert.throws(
    () =>
      normalizeCompanionCommand({
        id: "confirm-intake",
        type: "scenario.intake.confirm",
        payload: { force: true },
      }),
    CompanionProtocolError,
  );
});

test("translates welcome desired state into normal commands", () => {
  assert.deepEqual(
    desiredStateToCommands({
      volume: { percent: 55, muted: false },
      radio: { stationId: "deutschlandfunk", playback: "playing" },
      weather: { location: "Halle (Saale)" },
      settings: { lowPerformanceMode: true },
      voiceAssistant: {
        voice: "marin",
        speakingSpeed: 0.9,
        prompt: "Bitte kurz antworten.",
      },
      view: "photos",
      photosRevision: 4,
    }),
    [
      { id: "desired-0", type: "volume.set", payload: { percent: 55 } },
      { id: "desired-1", type: "volume.mute", payload: { muted: false } },
      {
        id: "desired-2",
        type: "radio.play",
        payload: { stationId: "deutschlandfunk" },
      },
      {
        id: "desired-3",
        type: "weather.location.update",
        payload: { location: "Halle (Saale)" },
      },
      {
        id: "desired-4",
        type: "settings.patch",
        payload: { lowPerformanceMode: true },
      },
      {
        id: "desired-5",
        type: "settings.patch",
        payload: { realtimeVoice: "marin" },
      },
      {
        id: "desired-6",
        type: "settings.patch",
        payload: { realtimeSpeakingSpeed: 0.9 },
      },
      {
        id: "desired-7",
        type: "basePrompt.update",
        payload: { prompt: "Bitte kurz antworten." },
      },
      {
        id: "desired-8",
        type: "navigation.open",
        payload: { view: "photos" },
      },
      {
        id: "desired-9",
        type: "photos.refresh",
        payload: { revision: 4 },
      },
    ],
  );

  assert.deepEqual(
    desiredStateToCommands({
      radio: { stationId: "deutschlandfunk", playback: "paused" },
    }),
    [{ id: "desired-0", type: "radio.pause", payload: undefined }],
  );
});

test("gait commands keep a strict payload and action allowlist", () => {
  assert.deepEqual(normalizeCompanionCommand({ id: "gait", type: "gait.prepare", payload: { durationSeconds: 45, view: "side", distanceMeters: null } }), { id: "gait", type: "gait.prepare", settings: { durationSeconds: 45, view: "side", distanceMeters: null } });
  assert.deepEqual(normalizeCompanionCommand({ id: "stop", type: "gait.stop" }), { id: "stop", type: "gait.stop" });
  assert.throws(() => normalizeCompanionCommand({ id: "start", type: "gait.start", payload: { skipQuality: true } }));
  assert.throws(() => normalizeCompanionCommand({ id: "gait", type: "gait.prepare", payload: { durationSeconds: 1, view: "side", distanceMeters: null } }));
});

test("audio commands validate kinds, IDs, defaults and unexpected parameters", () => {
  assert.deepEqual(normalizeCompanionCommand({id:"audio",type:"audio.devices.list"}), {id:"audio",type:"audio.devices.list"});
  for (const type of ["audio.input.select", "audio.speaker.select"] as const) {
    for (const deviceId of ["microphone-usb", null])
      assert.deepEqual(normalizeCompanionCommand({id:"select",type,payload:{deviceId}}), {id:"select",type,deviceId});
    for (const payload of [undefined, {}, {deviceId:""}, {deviceId:12}, {deviceId:"x".repeat(257)}, {deviceId:"mic",extra:true}])
      assert.throws(()=>normalizeCompanionCommand({id:"bad",type,payload}), CompanionProtocolError);
  }
  assert.throws(()=>normalizeCompanionCommand({id:"bad",type:"audio.devices.list",payload:{record:true}}), CompanionProtocolError);
});

test("remote Wi-Fi validates exact payloads without echoing passwords", () => {
  const payload = { ssid: " Home ", passphrase: "secret-word", security: "wpa", hidden: false };
  assert.deepEqual(normalizeCompanionCommand({ id: "wifi", type: "wifi.connect", payload }), {
    id: "wifi", type: "wifi.connect", network: payload,
  });
  assert.deepEqual(normalizeCompanionCommand({ id: "scan", type: "wifi.scan" }), { id: "scan", type: "wifi.scan" });
  for (const bad of [ { ...payload, ssid: "ä".repeat(17) }, { ...payload, passphrase: "short" },
    { ...payload, security: "enterprise" }, { ...payload, hidden: "true" }, { ...payload, command: "nmcli" },
    { ...payload, security: "none" }, { ...payload, ssid: "bad\0name" } ]) {
    assert.throws(() => normalizeCompanionCommand({ id: "bad", type: "wifi.connect", payload: bad }),
      error => error instanceof Error && !error.message.includes("secret-word"));
  }
  assert.throws(() => normalizeCompanionCommand({ id: "scan", type: "wifi.scan", payload }));
});


test("network modes accept only the explicit radio policy allowlist", () => {
  for (const mode of ["wifi-preferred", "wifi-only", "sim-only"]) {
    assert.deepEqual(normalizeCompanionCommand({ id: "mode", type: "wifi.mode", payload: { mode } }), { id: "mode", type: "wifi.mode", mode });
  }
  for (const payload of [{ mode: "auto" }, { mode: "sim-only", command: "anything" }, null]) {
    assert.throws(() => normalizeCompanionCommand({ id: "mode", type: "wifi.mode", payload }));
  }
});

test("validates Puck management commands without accepting arbitrary programs", () => {
  const payload = { action: "configure", address: "aa:bb:cc:dd:ee:ff", config: { motionEnabled: true, buttonEnabled: false, sensitivity: "medium", cooldownSeconds: 60 } };
  assert.equal(normalizeCompanionCommand({ id: "puck", type: "bluetooth.manage", payload }).type, "bluetooth.manage");
  for (const invalid of [{ ...payload, source: "reset()" }, { ...payload, action: "eval" }, { ...payload, address: "bad" }, { ...payload, config: { ...payload.config, cooldownSeconds: 0 } }])
    assert.throws(() => normalizeCompanionCommand({ id: "puck", type: "bluetooth.manage", payload: invalid }));
});
