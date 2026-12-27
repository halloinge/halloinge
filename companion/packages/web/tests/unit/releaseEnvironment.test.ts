import { afterEach, expect, it, vi } from "vitest";
import target from "../../release-target";
import {
  checkReleaseEnvironment,
  selfHostedTarget,
} from "../../releaseEnvironment";
import {
  buildCompanionBackendUrl,
  companionSocketUrl,
} from "../../src/helpers/backendBaseUrl";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("rejects missing and mismatched production settings", () => {
  expect(() => checkReleaseEnvironment(target)).not.toThrow();
  for (const key of Object.keys(target)) {
    for (const value of ["", "https://dev.invalid/v1/"]) {
      expect(() =>
        checkReleaseEnvironment({ ...target, [key]: value }),
      ).toThrow();
    }
  }
});

it("ignores legacy backend selections and derives both sockets from the API", () => {
  vi.stubEnv("PROD", true);
  vi.stubEnv("REACT_APP_SERVER_BASE_URL", target.REACT_APP_SERVER_BASE_URL);
  const getItem = vi.fn(() => "dev");
  vi.stubGlobal("window", { localStorage: { getItem } });
  expect(buildCompanionBackendUrl("/users")).toBe(
    target.REACT_APP_SERVER_BASE_URL + "users",
  );
  for (const channel of ["sync", "calls"] as const) {
    expect(companionSocketUrl(channel)).toBe(
      target.REACT_APP_SERVER_BASE_URL.replace("https:", "wss:") +
        "companion/ws/" +
        channel,
    );
  }
  expect(getItem).not.toHaveBeenCalled();
  expect(() => buildCompanionBackendUrl("https://other.invalid/v1/")).toThrow();
});

it("pins the whole self-hosted application to one explicitly chosen HTTPS origin", () => {
  expect(
    selfHostedTarget("https://app.example.org").REACT_APP_SERVER_BASE_URL,
  ).toBe("https://app.example.org/v1/");
  for (const bad of [
    "http://app.example.org",
    "https://app.example.org/path",
    "https://a@b.example.org",
    "https://app.example.org?x",
  ]) {
    expect(() => selfHostedTarget(bad)).toThrow();
  }
});
