import { afterEach, expect, it, vi } from "vitest";
import { connectCaptions } from "components/VideoCall/useCallCaptions";

const model = vi.hoisted(() => ({
  loaded: () => {},
  result: (_message: unknown) => {},
  terminate: vi.fn(),
  source: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
  close: vi.fn(),
}));
vi.mock("vosk-browser", () => ({
  Model: class {
    ready = true;
    on(event: string, handler: () => void) {
      if (event === "load") model.loaded = handler;
    }
    terminate = model.terminate;
    KaldiRecognizer = class {
      on(event: string, handler: (message: unknown) => void) {
        if (event === "result") model.result = handler;
      }
    };
  },
}));

function setup() {
  const AudioContext = class {
    audioWorklet = { addModule: async () => {} };
    resume = async () => {};
    close = async () => { model.close(); };
    createMediaStreamSource = model.source;
  };
  const AudioWorkletNode = class {
    port = { close: vi.fn() };
    disconnect = vi.fn();
  };
  vi.stubGlobal("window", { AudioContext, AudioWorkletNode, setTimeout, clearTimeout, location: { href: "https://example.invalid/" } });
  vi.stubGlobal("AudioContext", AudioContext);
  vi.stubGlobal("AudioWorkletNode", AudioWorkletNode);
  vi.stubGlobal("MediaStream", class { constructor(public tracks: MediaStreamTrack[]) {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  const channel = Object.assign(new EventTarget(), { readyState: "open", send: vi.fn() });
  const render = vi.fn();
  const controller = connectCaptions(channel as unknown as RTCDataChannel, render);
  const track = Object.assign(new EventTarget(), { kind: "audio", readyState: "live" }) as MediaStreamTrack;
  channel.dispatchEvent(new MessageEvent("message", {
    data: JSON.stringify({ type: "captions.status", enabled: false }),
  }));
  return { controller, track, channel, render };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("requires confirmation, waits for local loading and only processes the selected remote audio", async () => {
  const { controller, track, channel, render } = setup();
  const before = model.loaded;
  controller.toggle(track);
  expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ preparation: "confirm", enabled: false }));
  controller.toggle(track);
  await vi.waitFor(() => expect(model.loaded).not.toBe(before));
  expect(model.source).not.toHaveBeenCalled();
  expect(channel.send).toHaveBeenCalledTimes(1);
  model.loaded();
  expect(model.source).toHaveBeenCalledWith(expect.objectContaining({ tracks: [track] }));
  model.result({ event: "result", result: { text: "Guten Morgen" } });
  expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ text: "Guten Morgen", enabled: true }));
  track.dispatchEvent(new Event("ended"));
  expect(model.terminate).toHaveBeenCalledOnce();
  expect(model.close).toHaveBeenCalledOnce();
  model.result({ event: "result", result: { text: "Verspätet" } });
  expect(render).toHaveBeenLastCalledWith(expect.objectContaining({ text: "", enabled: false }));
  expect(channel.send.mock.calls.map(([s]) => JSON.parse(s).enabled)).toEqual([false, true, false]);
  expect(JSON.stringify(channel.send.mock.calls)).not.toContain("Morgen");
  controller.dispose();
});

it("a late model cannot start after hanging up or cancelling", async () => {
  for (const action of ["cancel", "dispose"] as const) {
    const { controller, track, channel } = setup();
    const before = model.loaded;
    controller.toggle(track);
    controller.toggle(track);
    await vi.waitFor(() => expect(model.loaded).not.toBe(before));
    controller[action]();
    model.loaded();
    expect(model.source).not.toHaveBeenCalled();
    expect(channel.send).toHaveBeenCalledTimes(1);
    controller.dispose();
  }
  expect(model.terminate).toHaveBeenCalledTimes(2);
});
