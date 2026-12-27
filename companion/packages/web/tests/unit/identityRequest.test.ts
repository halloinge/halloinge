// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { identityRequest } from "../../src/helpers/identityRequest";

const bridge = vi.hoisted(() => ({ isNativePlatform: vi.fn(), request: vi.fn() }));
vi.mock("@capacitor/core", () => ({ Capacitor: bridge, CapacitorHttp: bridge }));
const origin = "https://mobile.invalid/v1/";

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("uses the native cookie jar for login, session checks and logout without following redirects", async () => {
  vi.stubEnv("REACT_APP_SERVER_BASE_URL", origin);
  const browser = vi.fn();
  vi.stubGlobal("fetch", browser);
  bridge.isNativePlatform.mockReturnValue(true);
  bridge.request.mockResolvedValue({ status: 200, data: { ok: true }, headers: { "set-cookie": "private" } });
  for (const [path, body] of [
    ["auth/sign-up/email", { name: "Fixture" }], ["session", {}], ["auth/sign-out", {}], ["session/config", undefined],
  ] as const) {
    const invite = path === "auth/sign-up/email" ? "test-code" : undefined;
    expect(await identityRequest(path, body, invite)).toEqual({ ok: true });
    const options = bridge.request.mock.lastCall?.[0];
    expect(options).toMatchObject({
      url: origin + path, method: body ? "POST" : "GET", data: body, disableRedirects: true,
      headers: { "x-companion": "web", Origin: window.location.origin },
    });
    expect(options.headers["x-registration-code"]).toBe(invite);
    expect(options.headers.cookie).toBeUndefined();
  }
  expect(browser).not.toHaveBeenCalled();
  for (const status of [307, 401, 500]) {
    bridge.request.mockResolvedValue({ status, data: { ok: true } });
    await expect(identityRequest("session", {})).rejects.toThrow("Identity request failed");
  }
  await expect(identityRequest("https://other.invalid", {})).rejects.toThrow("Unexpected API destination");
});

it("keeps credentialed browser requests on fetch", async () => {
  vi.stubEnv("REACT_APP_SERVER_BASE_URL", origin);
  bridge.isNativePlatform.mockReturnValue(false);
  const browser = vi.fn(async () => new Response('{"ok":true}'));
  vi.stubGlobal("fetch", browser);
  expect(await identityRequest("session", {})).toEqual({ ok: true });
  expect(browser).toHaveBeenCalledWith(origin + "session", expect.objectContaining({
    credentials: "include", method: "POST", cache: "no-store",
  }));
  expect(bridge.request).not.toHaveBeenCalled();
});
