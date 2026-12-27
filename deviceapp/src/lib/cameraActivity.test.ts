import assert from "node:assert/strict";
import { test } from "node:test";
import { createCameraActivity } from "./cameraActivity";

function videoTrack() {
  return Object.assign(new EventTarget(), { readyState: "live" as MediaStreamTrackState });
}

function stream(...tracks: ReturnType<typeof videoTrack>[]) {
  return { getVideoTracks: () => tracks } as unknown as MediaStream;
}

test("camera activity starts immediately and persists until every camera ends", () => {
  const activity = createCameraActivity();
  const changes: boolean[] = [];
  const unsubscribe = activity.subscribe(() => changes.push(activity.getSnapshot()));
  try {
    const first = videoTrack();
    const second = videoTrack();
    activity.track(stream(first));
    activity.track(stream(second));
    first.readyState = "ended";
    first.dispatchEvent(new Event("ended"));
    assert.equal(activity.getSnapshot(), true);
    second.readyState = "ended";
    second.dispatchEvent(new Event("ended"));
    assert.deepEqual(changes, [true, false]);
  } finally { unsubscribe(); }
});

test("explicit track.stop without ended event releases the screen lock", context => {
  context.mock.timers.enable({ apis: ["setInterval"] });
  const activity = createCameraActivity();
  const unsubscribe = activity.subscribe(() => {});
  try {
    const track = videoTrack();
    activity.track(stream(track));
    track.readyState = "ended";
    context.mock.timers.tick(250);
    assert.equal(activity.getSnapshot(), false);
  } finally { unsubscribe(); }
});

test("audio-only and already ended streams do not lock the screen", () => {
  const activity = createCameraActivity();
  activity.track(stream());
  const ended = videoTrack();
  ended.readyState = "ended";
  activity.track(stream(ended));
  assert.equal(activity.getSnapshot(), false);
});
