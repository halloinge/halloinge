import { afterEach, expect, it, vi } from "vitest";
import { waitForUploadConnection } from "components/SettingsApps/components/PhotoSettings/uploadConnection";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("holds an interrupted upload until reconnection instead of spending the next retries offline", async () => {
  vi.useFakeTimers();
  const target = new EventTarget();
  const network = { onLine: false };
  vi.stubGlobal("window", target);
  vi.stubGlobal("navigator", network);
  const done = vi.fn();
  const pending = waitForUploadConnection(new AbortController().signal).then(done);
  await vi.advanceTimersByTimeAsync(14_000);
  expect(done).not.toHaveBeenCalled();
  network.onLine = true;
  target.dispatchEvent(new Event("online"));
  await pending;
  expect(done).toHaveBeenCalledWith(true);
  expect(vi.getTimerCount()).toBe(0);
});

it("does not resume for a different profile or after a long outage", async () => {
  vi.useFakeTimers();
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  vi.stubGlobal("navigator", { onLine: false });
  const profile = new AbortController();
  const pending = waitForUploadConnection(profile.signal);
  profile.abort();
  expect(await pending).toBe(false);
  const timedOut = waitForUploadConnection(new AbortController().signal);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await timedOut).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
