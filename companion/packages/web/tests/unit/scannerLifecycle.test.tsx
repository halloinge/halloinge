// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Scanner from "../../src/components/Scanner";

vi.mock("ui/platform", () => ({ useIsDesktop: () => false }));
vi.mock("helpers/useCurrentUser", () => ({ useDebug: () => false }));
vi.mock("react-i18next", () => ({ Trans: ({ children }) => children }));
vi.mock("ui", () => ({ Empty: () => null, InlineLoading: () => null, Select: "select" }));
vi.mock("ui/AppIcon", () => ({ AppIcon: () => null }));
vi.mock("@zxing/browser", () => ({
  BrowserMultiFormatReader: class {
    decodeFromCanvas() {
      return {
        getText: () => "example",
        getBarcodeFormat: () => 5,
        getNumBits: () => 24,
      };
    }
  },
}));

let root: Root;
const getUserMedia = vi.fn();
const stop = vi.fn();
const stream = {
  getTracks: () => [{ stop }],
  getVideoTracks: () => [{ getSettings: () => ({ width: 640, height: 480 }) }],
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia, enumerateDevices: async () => [] } });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(640);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(480);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as any);
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
});

function renderScanner(onChange: () => void, open = true) {
  return act(async () => root.render(
    <Scanner open={open} kind="qr_code" onChange={onChange} closeModal={() => {}} />,
  ));
}

it("keeps the stream across renders, delivers codes to the latest handler and stops when closed", async () => {
  getUserMedia.mockResolvedValue(stream);
  const first = vi.fn();
  const next = vi.fn();
  await renderScanner(first);
  await renderScanner(next);
  expect(getUserMedia).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(300);
  expect(first.mock.calls).toEqual([[null]]);
  expect(next.mock.calls[0][0].getText()).toBe("example");
  await renderScanner(next, false);
  expect(stop).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(900);
  expect(next).toHaveBeenCalledTimes(1);
});

it("releases a camera that becomes available after unmount", async () => {
  const pending = Promise.withResolvers<typeof stream>();
  getUserMedia.mockReturnValue(pending.promise);
  await renderScanner(vi.fn());
  await act(async () => root.render(null));
  pending.resolve(stream);
  await pending.promise;
  expect(stop).toHaveBeenCalledTimes(1);
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});
