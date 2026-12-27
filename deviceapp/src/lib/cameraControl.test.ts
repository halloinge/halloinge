/// <reference types="node" />
import assert from "node:assert/strict";
import test from "node:test";
import {
  CAMERA_SELECTION_EVENT,
  getCameraState,
  preferredCameraConstraints,
  readSelectedCamera,
  selectCamera,
} from "./cameraControl";

test("remote camera selection persists, constrains capture and rejects missing devices", async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator"
  );
  const storage = new Map<string, string>();
  const events: string[] = [];
  let inputs = [
    { kind: "videoinput", deviceId: "front", label: "Frontkamera" },
    { kind: "videoinput", deviceId: "usb", label: "USB-Kamera" },
    { kind: "audioinput", deviceId: "mic", label: "Mikrofon" },
  ];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
      dispatchEvent: (event: Event) => events.push(event.type),
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: { enumerateDevices: async () => inputs },
    },
  });
  try {
    assert.equal((await getCameraState()).devices.length, 2);
    assert.deepEqual(preferredCameraConstraints({ facingMode: "user" }), {
      facingMode: "user",
    });
    assert.equal((await selectCamera("usb")).selectedDeviceId, "usb");
    assert.equal(readSelectedCamera(), "usb");
    assert.deepEqual(events, [CAMERA_SELECTION_EVENT]);
    assert.deepEqual(
      preferredCameraConstraints({
        facingMode: "user",
        width: { ideal: 1280 },
      }),
      {
        deviceId: { exact: "usb" },
        width: { ideal: 1280 },
      }
    );
    inputs = inputs.filter((input) => input.deviceId !== "usb");
    assert.match((await getCameraState()).message || "", /nicht verfügbar/);
    await assert.rejects(selectCamera("unknown"), /nicht mehr verfügbar/);
    assert.equal(readSelectedCamera(), "usb");
    assert.deepEqual(preferredCameraConstraints(), {
      deviceId: { exact: "usb" },
    });
    assert.equal((await selectCamera(null)).selectedDeviceId, null);
    assert.deepEqual(preferredCameraConstraints(), {});
    inputs = [];
    assert.match((await getCameraState()).message || "", /Keine Kamera/);
  } finally {
    if (originalWindow)
      Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (originalNavigator)
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
