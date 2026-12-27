/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAudioOutputState } from "./audioOutputControl";

test("normalizes bounded Bluetooth audio output state", () => {
  assert.deepEqual(
    normalizeAudioOutputState({
      available: true,
      controller: "linux-bluez-pulseaudio",
      selectedDeviceAddress: "aa:bb:cc:dd:ee:ff",
      activeDeviceAddress: "AA:BB:CC:DD:EE:FF",
      devices: [
        {
          address: "aa:bb:cc:dd:ee:ff",
          name: "Wohnzimmer Box",
          paired: true,
          trusted: true,
          connected: true,
          audioCapable: true,
          active: true,
        },
        { address: "not-an-address", name: "ignored" },
      ],
    }),
    {
      available: true,
      controller: "electron-linux-bluez-pulseaudio",
      selectedDeviceAddress: "AA:BB:CC:DD:EE:FF",
      activeDeviceAddress: "AA:BB:CC:DD:EE:FF",
      devices: [
        {
          address: "AA:BB:CC:DD:EE:FF",
          name: "Wohnzimmer Box",
          paired: true,
          trusted: true,
          connected: true,
          audioCapable: true,
          active: true,
        },
      ],
    },
  );
});
