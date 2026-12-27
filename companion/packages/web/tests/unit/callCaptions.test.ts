import { afterEach, expect, it, vi } from "vitest";
import { connectCaptions } from "components/VideoCall/useCallCaptions";

afterEach(() => vi.unstubAllGlobals());

it("notifies both callers and drops local text when recognition fails", () => {
  const receive = (enabled: boolean) => new MessageEvent("message", {
    data: JSON.stringify({ type: "captions.status", enabled, probe: true }),
  });
  const channel = Object.assign(new EventTarget(), { readyState: "open", send: vi.fn() });
  const rendered = vi.fn();
  const controller = connectCaptions(channel as unknown as RTCDataChannel, rendered);
  const local = { processLocally: false, start: vi.fn(), abort: vi.fn(), onerror: null, onresult: null };
  vi.stubGlobal("window", { webkitSpeechRecognition: class { constructor() { return local; } } });
  channel.dispatchEvent(receive(true));
  expect(rendered).toHaveBeenLastCalledWith(expect.objectContaining({ peerEnabled: true, enabled: false }));
  expect(local.start).not.toHaveBeenCalled();
  const track = { kind: "audio", readyState: "live" } as MediaStreamTrack;
  controller.toggle(track);
  expect(local.processLocally).toBe(true);
  expect(local.start).toHaveBeenCalledWith(track);
  local.onresult({ results: [[{ transcript: "Ein Satz" }]] });
  expect(rendered).toHaveBeenLastCalledWith(expect.objectContaining({ text: "Ein Satz", enabled: true }));
  local.onerror();
  expect(local.abort).toHaveBeenCalledOnce();
  expect(rendered).toHaveBeenLastCalledWith(expect.objectContaining({ text: "", enabled: false }));
  expect(channel.send.mock.calls.map(([data]) => JSON.parse(data).enabled)).toEqual([false, false, true, false]);
  expect(JSON.stringify(channel.send.mock.calls)).not.toContain("Ein Satz");
  controller.dispose();
});
