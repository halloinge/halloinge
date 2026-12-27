// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useOutgoingScreen } from "../../src/components/VideoCall/useOutgoingScreen";

let root: Root;
let controls: ReturnType<typeof useOutgoingScreen>;
const original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

afterEach(async () => {
  await act(async () => root?.unmount());
  if (original) Object.defineProperty(navigator, "mediaDevices", original);
  else Reflect.deleteProperty(navigator, "mediaDevices");
  vi.unstubAllGlobals();
});

async function setup() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const camera = { kind: "video", readyState: "live" };
  const display = Object.assign(new EventTarget(), { readyState: "live", stop: vi.fn() });
  const stream = { getTracks: () => [display], getVideoTracks: () => [display] };
  const picker = vi.fn(async () => stream);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getDisplayMedia: picker } });
  const sender = { track: camera, replaceTrack: vi.fn(async (_track: unknown) => undefined) };
  const connection = { current: { getSenders: () => [sender] } as unknown as RTCPeerConnection };
  const channel = Object.assign(new EventTarget(), { readyState: "open", send: vi.fn() });
  function Test({ active }: { active: boolean }) {
    controls = useOutgoingScreen(connection, active ? channel as unknown as RTCDataChannel : null);
    return null;
  }
  root = createRoot(document.createElement("div"));
  const render = (active: boolean) => act(async () => root.render(<Test active={active} />));
  await render(true);
  await act(async () => { channel.dispatchEvent(new MessageEvent("message", { data: "companion-screen.ready" })); });
  return { camera, channel, display, sender, picker, stream, render };
}

it("sends a display only after a click, then restores the camera on browser stop", async () => {
  const { camera, channel, display, sender, picker } = await setup();
  expect(picker).not.toHaveBeenCalled();
  await act(async () => controls.start());
  expect(picker).toHaveBeenCalledWith({ video: true, audio: false });
  expect(sender.replaceTrack).toHaveBeenCalledWith(display);
  expect(channel.send).toHaveBeenCalledWith("companion-screen.on");
  await act(async () => { display.dispatchEvent(new Event("ended")); });
  expect(sender.replaceTrack).toHaveBeenLastCalledWith(camera);
  expect(display.stop).toHaveBeenCalledOnce();
  expect(channel.send).toHaveBeenLastCalledWith("companion-screen.off");
});

it("discards a late browser selection after hangup or a group transition", async () => {
  const { sender, picker, display, stream, render } = await setup();
  let select!: () => void;
  picker.mockImplementationOnce(() => new Promise(resolve => { select = () => resolve(stream); }));
  let request!: Promise<void>;
  await act(async () => { request = controls.start(); });
  await render(false);
  await act(async () => { select(); await request; });
  expect(display.stop).toHaveBeenCalledOnce();
  expect(sender.replaceTrack).not.toHaveBeenCalled();
});

it("releases capture when the peer rejects the display track", async () => {
  const { sender, display, camera } = await setup();
  sender.replaceTrack.mockRejectedValueOnce(new Error("unsupported"));
  await act(async () => controls.start());
  expect(display.stop).toHaveBeenCalledOnce();
  expect(sender.replaceTrack).toHaveBeenLastCalledWith(camera);
  expect(controls.status).toBe("idle");
});
