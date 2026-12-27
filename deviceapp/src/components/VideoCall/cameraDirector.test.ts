import assert from "node:assert/strict";
import test from "node:test";
import { createCameraDirector } from "./cameraDirector";
import { ROOM_FRAMING } from "./cameraFraming";

test("director preserves audio, crops the transmitted track, and releases source, worker and timer", async () => {
  let tick = () => {},
    cleared = false,
    workerStopped = false;
  const draws: unknown[][] = [];
  const sourceVideo = {
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
  const audio = {
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
  const outputVideo = {
    stopped: false,
    stop() {
      this.stopped = true;
    },
  };
  const added: unknown[] = [];
  const output = {
    getVideoTracks: () => [outputVideo],
    addTrack: (track: unknown) => added.push(track),
  };
  const video = {
    videoWidth: 1920,
    videoHeight: 1080,
    readyState: 4,
    srcObject: null,
    muted: false,
    playsInline: false,
    play: async () => {},
    pause: () => {},
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: (...args: unknown[]) => draws.push(args) }),
    captureStream: () => output,
  };
  const originals = new Map<string, PropertyDescriptor | undefined>();
  const set = (key: string, value: unknown) => {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  };
  set("document", {
    createElement: (tag: string) => (tag === "canvas" ? canvas : video),
  });
  set("window", {
    setInterval: (callback: () => void) => {
      tick = callback;
      return 42;
    },
    clearInterval: (id: number) => {
      cleared = id === 42;
    },
  });
  set(
    "Worker",
    class {
      onmessage = null;
      onerror = null;
      postMessage() {}
      terminate() {
        workerStopped = true;
      }
    }
  );
  try {
    const source = {
      getAudioTracks: () => [audio],
      getTracks: () => [sourceVideo, audio],
    } as unknown as MediaStream;
    const director = createCameraDirector(source);
    assert.deepEqual(added, [audio]);
    assert.equal(director.stream, output);
    director.setFraming({ ...ROOM_FRAMING, mode: "manual", zoom: 3, x: 1 });
    for (let i = 0; i < 80; i++) tick();
    const last = draws.at(-1)!;
    assert.ok(
      (last[3] as number) < 650,
      "cropped source pixels are drawn into the output canvas"
    );
    assert.ok(
      (last[1] as number) > 1200,
      "pan changes the actual transmitted frame"
    );
    director.setFraming({ ...ROOM_FRAMING, mode: "person", zoom: 2 });
    director.stop();
    assert.ok(
      cleared &&
        workerStopped &&
        outputVideo.stopped &&
        sourceVideo.stopped &&
        audio.stopped
    );
    assert.equal(video.srcObject, null);
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
