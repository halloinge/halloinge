import test from "node:test";
import assert from "node:assert/strict";
import { VideoFrameClock, observeVideoFrames } from "./videoFrames";
const stamp = (frame: number, hz = 24) => ({
  mediaTime: frame / hz,
  presentedFrames: frame + 1,
});
test("a full 24 fps sequence retains presentation times without duplicate evidence", () => {
  const clock = new VideoFrameClock();
  clock.reset(stamp(0));
  for (let i = 1; i <= 575; i++) {
    assert.equal(clock.sample(stamp(i)), "fresh");
    assert.equal(clock.sample(stamp(i)), "duplicate");
  }
  assert.equal(clock.summary.receivedFrames, 575);
  assert.equal(clock.summary.discontinuities, 0);
  assert.equal(clock.summary.lastMediaTimeMs, (575 / 24) * 1000);
});
test("one missed callback is a gap even when less than 150 ms elapsed", () => {
  const clock = new VideoFrameClock();
  clock.reset(stamp(0));
  clock.sample(stamp(1));
  assert.equal(clock.sample(stamp(3)), "gap");
  assert.equal(clock.summary.missedCallbacks, 1);
});
test("missing source frames are detected even with a continuous compositor counter", () => {
  const clock = new VideoFrameClock();
  for (let i = 0; i < 5; i++) clock.sample(stamp(i));
  assert.equal(clock.sample({ mediaTime: 6 / 24, presentedFrames: 6 }), "gap");
  assert.equal(clock.summary.missedCallbacks, 0);
  assert.equal(clock.summary.discontinuities, 1);
});
test("counter resets, backwards seeks, invalid and frozen timestamps are not observations", () => {
  for (const value of [
    { mediaTime: 0.15, presentedFrames: 1 },
    { mediaTime: 0.05, presentedFrames: 5 },
    { mediaTime: NaN, presentedFrames: 5 },
    { mediaTime: 0.15, presentedFrames: Infinity },
  ]) {
    const clock = new VideoFrameClock();
    clock.reset({ mediaTime: 0.1, presentedFrames: 4 });
    assert.equal(clock.sample(value), "gap");
  }
});
test("source reset discards timing history and returns an independent summary", () => {
  const clock = new VideoFrameClock();
  clock.sample(stamp(0));
  clock.sample(stamp(4));
  const previous = clock.summary;
  clock.reset();
  assert.equal(clock.sample(stamp(0)), "fresh");
  assert.equal(clock.summary.discontinuities, 0);
  assert.equal(previous.discontinuities, 1);
});
test("cancelling a subscription prevents queued callbacks from observing a replaced video", () => {
  const pending = new Map<number, VideoFrameRequestCallback>();
  const cancelled: number[] = [],
    times: number[] = [];
  let id = 0;
  const video = {
    requestVideoFrameCallback(cb: VideoFrameRequestCallback) {
      pending.set(++id, cb);
      return id;
    },
    cancelVideoFrameCallback(n: number) {
      cancelled.push(n);
    },
  };
  const stop = observeVideoFrames(video, (metadata) =>
    times.push(metadata.mediaTime)
  )!;
  pending.get(1)!(0, stamp(0) as VideoFrameCallbackMetadata);
  assert.deepEqual(times, [0]);
  assert.equal(id, 2);
  stop();
  pending.get(2)!(41, stamp(1) as VideoFrameCallbackMetadata);
  assert.deepEqual(times, [0]);
  assert.deepEqual(cancelled, [2]);
  assert.equal(id, 2);
});
test("unsupported browsers never fall back to fabricated playback-clock frames", () => {
  assert.equal(
    observeVideoFrames({} as HTMLVideoElement, () => assert.fail()),
    null
  );
});

test("a repeat presentation of the seed image does not invent a gap or fresh evidence", () => {
  const clock = new VideoFrameClock();
  clock.reset(stamp(0));
  assert.equal(clock.sample({ mediaTime: 0, presentedFrames: 2 }), "duplicate");
  assert.equal(
    clock.sample({ mediaTime: 1 / 24, presentedFrames: 3 }),
    "fresh"
  );
  assert.equal(clock.summary.receivedFrames, 1);
});
