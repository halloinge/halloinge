import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import {
  getScreenBrightness,
  SCREEN_BRIGHTNESS_CHANGED_EVENT,
  setScreenBrightness,
} from "./brightnessControl";

const originalFetch = globalThis.fetch;
const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator",
);
const originalWindowDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  "window",
);

function setBrowser(value: Record<string, unknown>) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "Windows NT 10.0" },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      setTimeout,
      clearTimeout,
      ...value,
    }),
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalNavigatorDescriptor) {
    Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "navigator");
  }
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, "window", originalWindowDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, "window");
  }
});

test("prefers the Electron native brightness bridge", async () => {
  setBrowser({
    avatarmedikiShell: {
      brightness: {
        get: async () => ({
          available: true,
          percent: 63,
          controller: "linux-backlight",
        }),
      },
    },
  });

  assert.deepEqual(await getScreenBrightness(), {
    available: true,
    percent: 63,
    controller: "electron-linux-backlight",
  });
});

test("uses the Android native brightness bridge", async () => {
  const applied: number[] = [];
  setBrowser({
    AvatarMediKiAndroid: {
      getBrightness: () =>
        JSON.stringify({
          available: true,
          percent: 58,
          controller: "android-window",
        }),
      setBrightness: (percent: number) => {
        applied.push(percent);
        return JSON.stringify({
          available: true,
          percent,
          controller: "android-window",
        });
      },
    },
  });

  assert.deepEqual(await getScreenBrightness(), {
    available: true,
    percent: 58,
    controller: "android-window",
  });
  assert.equal((await setScreenBrightness(72)).percent, 72);
  assert.deepEqual(applied, [72]);
});

test("uses the local Windows device helper and emits the applied value", async () => {
  setBrowser({});
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), init });
    return Response.json({ available: true, percent: 77 });
  };
  const received: number[] = [];
  window.addEventListener(SCREEN_BRIGHTNESS_CHANGED_EVENT, (event) => {
    received.push((event as CustomEvent<{ percent: number }>).detail.percent);
  });

  const result = await setScreenBrightness(77);

  assert.equal(result.percent, 77);
  assert.equal(requests[0]?.url, "http://127.0.0.1:17837/v1/brightness");
  assert.equal(requests[0]?.init?.method, "POST");
  assert.deepEqual(received, [77]);
});

test("reports an unreachable Windows helper as unavailable", async () => {
  setBrowser({});
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };

  const result = await getScreenBrightness();

  assert.equal(result.available, false);
  assert.equal(result.controller, "windows-helper");
  assert.match(result.message || "", /fetch failed/);
});
