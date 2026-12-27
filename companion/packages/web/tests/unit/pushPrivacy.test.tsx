// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { PushNotifications } from "@capacitor/push-notifications";
import { appLink, nativeNavigation } from "../../src/helpers/appLink";
import usePushNotifications from "../../src/helpers/notifications/usePush";

const { events, remove, device } = vi.hoisted(() => ({
  events: new Map<string, (event: unknown) => void>(),
  remove: vi.fn(),
  device: { platform: "android", permission: "granted" },
}));
vi.mock("helpers/useAccount", () => ({
  default: () => ({ user: { sub: "local-user" }, isAuthenticated: true, reduxToken: "test-session" }),
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => device.platform } }));
vi.mock("@capacitor-community/fcm", () => ({ FCM: { getToken: async () => ({ token: "private-fcm" }) } }));
vi.mock("@capacitor/push-notifications", () => ({
  PushNotifications: {
    checkPermissions: async () => ({ receive: device.permission }),
    requestPermissions: async () => ({ receive: device.permission }),
    register: async () => events.get("registration")?.({ value: "private-push" }),
    addListener: async (name: string, callback: (event: unknown) => void) => {
      events.set(name, callback);
      return { remove };
    },
  },
}));

afterEach(() => {
  events.clear();
  remove.mockClear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps OAuth callbacks, pairing secrets and foreign URLs out of navigation", () => {
  const base = "https://local.invalid";
  for (const value of [
    "https://other.invalid/",
    "/login?code=example",
    "/?pairingSecret=test",
    "//other.invalid/",
    "/?ticket=test",
  ]) {
    expect(appLink(value, base)).toBeNull();
  }
  expect(appLink(base + "/apps?patient=test", base)).toBe("/apps?patient=test");
});


it("accepts only native invitation links or an approved web URL", () => {
  const org = "a".repeat(24);
  const code = "x".repeat(64);
  const path = "/" + org + "/invite/" + code;
  const valid = "com.halloinge.companion://invite/" + org + "/" + code;
  const origin = "https://local.invalid";
  expect(nativeNavigation(valid, origin)).toBe(path);
  expect(nativeNavigation(valid.replace(/^de/, "com"), origin)).toBe(path);
  expect(nativeNavigation(origin + path, origin)).toBe(path);
  for (const other of [valid + "?token=123", valid + "#more", valid.slice(1), valid.replace("invite", "redirect"), "https://other.invalid" + path]) {
    expect(nativeNavigation(other, origin)).toBeNull();
  }
});

it("recovers from an unanswered system prompt and ignores late permission responses", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubEnv("REACT_APP_SERVER_BASE_URL", "https://local.invalid/v1/");
  device.platform = "android";
  device.permission = "prompt";
  let reply!: (result: { receive: "granted" }) => void;
  vi.spyOn(PushNotifications, "requestPermissions").mockImplementationOnce(() =>
    new Promise(resolve => { reply = resolve; }));
  const request = vi.fn(async () => new Response(JSON.stringify({ available: true, enabled: false })));
  vi.stubGlobal("fetch", request);
  const history = { push: vi.fn() };
  let current!: ReturnType<typeof usePushNotifications>;
  function Probe() {
    current = usePushNotifications(history);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe />));
  await act(async () => current.toggle(true));
  expect(current.status).toBe("pending");
  await act(async () => { await vi.advanceTimersByTimeAsync(45001); });
  expect(current.status).toBe("error");
  await act(async () => reply({ receive: "granted" }));
  expect(request).toHaveBeenCalledTimes(1);
  device.permission = "granted";
  await act(async () => current.toggle(true));
  expect(current.status).toBe("on");
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => root.unmount());
});

it.each(["ios", "android", "denied"])("requires opt-in and keeps %s tokens and payloads private", async platform => {
  const log = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error")];
  const history = { push: vi.fn() };
  device.platform = platform;
  device.permission = platform === "denied" ? "denied" : "granted";
  const request = vi.fn(async (_url: string, _args: RequestInit) =>
    new Response(JSON.stringify({ available: true, enabled: false })));
  vi.stubGlobal("fetch", request);
  vi.stubEnv("REACT_APP_SERVER_BASE_URL", "https://local.invalid/v1/");
  vi.stubEnv("REACT_APP_AUTH_REDIRECT_URL", "https://local.invalid");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let current!: ReturnType<typeof usePushNotifications>;
  function Probe() {
    current = usePushNotifications(history);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Probe />));
  expect(current.status).toBe("off");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][1].method).toBe("GET");
  await act(async () => current.toggle(true));
  if (platform === "denied") {
    expect(request).toHaveBeenCalledTimes(1);
    expect(current.status).toBe("denied");
  } else {
    expect(current.status).toBe("on");
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][1].method).toBe("PUT");
    expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({
      token: platform === "ios" ? "private-fcm" : "private-push", platform,
    });
    act(() => {
      events.get("pushNotificationActionPerformed")?.({ notification: { data: { url: "/login?code=secret" } } });
      events.get("pushNotificationReceived")?.({ data: { type: "callback" }, body: "private content" });
    });
    expect(current.notice).toBe(true);
    expect(JSON.stringify(current)).not.toContain("private");
    expect(history.push).not.toHaveBeenCalled();
    act(() => { events.get("pushNotificationActionPerformed")?.({ notification: { data: { type: "callback" } } }); });
    expect(history.push).toHaveBeenCalledWith("/");
    await act(async () => current.toggle(false));
    expect(request.mock.calls[2][1].method).toBe("DELETE");
    expect(current.status).toBe("off");
    await act(async () => { await events.get("registration")?.({ value: "stale-token" }); });
    expect(request).toHaveBeenCalledTimes(3);
  }
  await act(async () => root.unmount());
  expect(remove).toHaveBeenCalledTimes(4);
  for (const spy of log) expect(spy).not.toHaveBeenCalled();
});
