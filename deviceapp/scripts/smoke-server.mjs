#!/usr/bin/env node

import WebSocket from "ws";

const DEFAULT_BASE_URL = "http://127.0.0.1:3203";
const HTTP_TIMEOUT_MS = 8_000;
const WEBSOCKET_TIMEOUT_MS = 5_000;
const EXPECTED_RUNTIME_CONFIG_KEYS = [
  "authMode",
  "memoWssUrl",
  "deviceId",
  "avatarMedikiDeviceId",
  "calendarId",
  "companionApiUrl",
  "companionDeviceSocketUrl",
  "webRtcIceServers",
  "weatherLocation",
].sort();

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Usage:
  BASE_URL=http://127.0.0.1:3203 node scripts/smoke-server.mjs
  node scripts/smoke-server.mjs http://127.0.0.1:3203

The target must be a production server running in memo-api-key auth mode.`);
  process.exit(0);
}

const rawBaseUrl = process.env.BASE_URL || process.argv[2] || DEFAULT_BASE_URL;
let baseUrl;

try {
  baseUrl = new URL(rawBaseUrl);
  if (baseUrl.protocol !== "http:" && baseUrl.protocol !== "https:") {
    throw new Error("only http: and https: URLs are supported");
  }
} catch {
  console.error("[FATAL] BASE_URL must be a valid HTTP or HTTPS URL");
  process.exit(1);
}

const failures = [];
let passed = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function responseSummary(result) {
  const contentType = result.response.headers.get("content-type") || "none";
  return `status=${result.response.status}, content-type=${contentType}`;
}

async function request(pathname, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  const url = new URL(pathname, baseUrl);

  try {
    const response = await fetch(url, {
      redirect: "manual",
      ...options,
      signal: controller.signal,
    });
    const text = await response.text();
    let json;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    return { url, response, text, json };
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error(`${url.pathname} timed out after ${HTTP_TIMEOUT_MS} ms`);
    }
    throw new Error(`${url.pathname} request failed`);
  } finally {
    clearTimeout(timeout);
  }
}

function expectStatus(result, expectedStatus) {
  const expected = Array.isArray(expectedStatus)
    ? expectedStatus
    : [expectedStatus];
  assert(
    expected.includes(result.response.status),
    `${result.url.pathname} expected HTTP ${expected.join(" or ")}; ${responseSummary(result)}`,
  );
}

function expectJsonError(result, expectedStatus) {
  expectStatus(result, expectedStatus);
  assert(
    result.json && typeof result.json === "object",
    `${result.url.pathname} should return a JSON error; ${responseSummary(result)}`,
  );
  assert(
    typeof result.json.error === "string" && result.json.error.length > 0,
    `${result.url.pathname} JSON response is missing a non-empty error field; ${responseSummary(result)}`,
  );
}

function hasNoStore(response) {
  return (response.headers.get("cache-control") || "")
    .toLowerCase()
    .split(",")
    .map((value) => value.trim())
    .includes("no-store");
}

async function expectSpaRoute(pathname) {
  const result = await request(pathname);
  expectStatus(result, 200);
  assert(
    (result.response.headers.get("content-type") || "").includes("text/html"),
    `${pathname} should return HTML; ${responseSummary(result)}`,
  );
  assert(
    /id=["']root["']/.test(result.text),
    `${pathname} did not return the Vite application shell; ${responseSummary(result)}`,
  );
}

function parseRuntimeConfig(source) {
  const marker = "__AVATARMEDIKI_CONFIG__";
  const markerIndex = source.indexOf(marker);
  assert(markerIndex >= 0, `runtime config does not assign ${marker}`);

  const objectStart = source.indexOf("{", markerIndex);
  const objectEnd = source.lastIndexOf("}");
  assert(
    objectStart >= 0 && objectEnd > objectStart,
    "runtime config does not contain a serialized object",
  );

  try {
    return JSON.parse(source.slice(objectStart, objectEnd + 1));
  } catch {
    throw new Error("runtime config object is not valid JSON");
  }
}

function expectSocketRejection(pathname) {
  const url = new URL(pathname, baseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return new Promise((resolve, reject) => {
    const client = new WebSocket(url);
    const timer = setTimeout(() => client.terminate(), WEBSOCKET_TIMEOUT_MS);
    client.once("open", () => {
      if (url.pathname === "/calls") client.send(JSON.stringify({ type: "call", to: "other" }));
    });
    client.once("message", () => reject(new Error("Received unauthenticated data")));
    client.once("error", reject);
    client.once("close", code => {
      clearTimeout(timer);
      if (code === 1008) resolve();
      else reject(new Error("Expected policy rejection, got " + code));
    });
  });
}

async function run(name, test) {
  try {
    await test();
    passed += 1;
    console.log(`[PASS] ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`[FAIL] ${name}: ${error?.stack || error}`);
  }
}

async function main() {
  console.log(`Smoke testing ${baseUrl.origin}`);

  await run("health endpoint", async () => {
    const result = await request("/healthz");
    expectStatus(result, 200);
    assert(
      result.json?.ok === true || result.text.trim().toLowerCase() === "ok",
      `/healthz should report ok; ${responseSummary(result)}`,
    );
  });

  await run("standalone phone setup without a device session", async () => {
    const page = await request("/wifi-transfer.html");
    expectStatus(page, 200);
    assert(page.text.includes('src="/wifi-transfer.mjs"') && page.text.includes("connect-src 'none'"),
      "Phone setup must use the standalone page with network requests disabled.");
    for (const [file, type] of [["mjs", "javascript"], ["css", "text/css"]]) {
      const asset = await request("/wifi-transfer." + file);
      expectStatus(asset, 200);
      assert(asset.response.headers.get("content-type")?.includes(type), "Missing phone setup " + file);
    }
  });

  await run("runtime config shape and cache policy", async () => {
    const result = await request("/runtime-config.js");
    expectStatus(result, 200);
    assert(
      (result.response.headers.get("content-type") || "").includes(
        "javascript",
      ),
      `/runtime-config.js should be JavaScript; ${responseSummary(result)}`,
    );
    assert(
      hasNoStore(result.response),
      `/runtime-config.js must use Cache-Control: no-store; ${responseSummary(result)}`,
    );

    const config = parseRuntimeConfig(result.text);
    const keys = Object.keys(config).sort();
    assert(
      JSON.stringify(keys) === JSON.stringify(EXPECTED_RUNTIME_CONFIG_KEYS),
      `runtime config keys differ: expected ${EXPECTED_RUNTIME_CONFIG_KEYS.join(", ")}; received ${keys.join(", ")}`,
    );
    for (const key of EXPECTED_RUNTIME_CONFIG_KEYS) {
      assert(
        typeof config[key] === "string",
        `runtime config ${key} must be a string`,
      );
    }
    assert(
      config.authMode === "memo-api-key",
      `runtime config authMode must be memo-api-key for this smoke test, received ${JSON.stringify(config.authMode)}`,
    );
  });

  for (const pathname of [
    "/",
    "/menu/weather",
    "/menu/activation",
    "/menu/movement",
    "/menu/biography",
    "/menu/painting",
    "/menu/whatsapp",
    "/menu/apps/community.einkaufsliste",
    "/settings",
    "/settings/wifi",
    "/test-data-recorder",
    "/download-tools",
    "/design-system",
  ]) {
    await run(`SPA route ${pathname}`, () => expectSpaRoute(pathname));
  }

  await run("Windows kiosk launcher download", async () => {
    const result = await request(
      "/downloads/OMAT-Windows-Kiosk-Launcher.zip",
    );
    expectStatus(result, 200);
    assert(
      (result.response.headers.get("content-type") || "").includes("zip"),
      `kiosk launcher should be served as a ZIP file; ${responseSummary(result)}`,
    );
    assert(
      result.text.startsWith("PK"),
      `kiosk launcher does not have a ZIP signature; ${responseSummary(result)}`,
    );
    assert(
      hasNoStore(result.response),
      `kiosk launcher must use Cache-Control: no-store; ${responseSummary(result)}`,
    );
  });

  await run("unknown route returns 404", async () => {
    const result = await request("/__avatarmediki_smoke_not_found__");
    expectStatus(result, 404);
  });

  await run("production video recorder route returns 404", async () => {
    const result = await request("/settings/video-recorder");
    expectStatus(result, 404);
  });

  await run("memo auth profile returns 204", async () => {
    const result = await request("/auth/profile");
    expectStatus(result, 204);
    assert(
      hasNoStore(result.response),
      `/auth/profile must use Cache-Control: no-store; ${responseSummary(result)}`,
    );
    assert(result.text === "", "/auth/profile 204 response must not have a body");
  });

  for (const [pathname, method] of [
    ["/api/weather", "GET"],
    ["/api/analyzevideo", "POST"],
    ["/api/yolo", "POST"],
    ["/api/ai/realtime-session", "POST"],
    ["/api/guide/speech", "POST"],
    ["/api/documents/speech", "POST"],
    ["/api/paperlesspaper/upload-device-image", "POST"],
    ["/api/test-recordings", "GET"],
    ["/api/device-pairing/marketplace", "GET"],
    ["/api/device-pairing/marketplace/community.einkaufsliste/actions", "POST"],
    ["/api/device-pairing/marketplace/community.beispiel/invoke", "POST"],
  ]) {
    await run("anonymous access denied for " + pathname, async () => {
      expectJsonError(await request(pathname, { method }), 401);
    });
  }
  await run("call identity cannot be set by URL", () => expectSocketRejection("/calls?userId=smoke"));
  await run("realtime requires a ticket", () => expectSocketRejection("/realtime"));

  console.log(`\nSmoke test result: ${passed} passed, ${failures.length} failed.`);
  if (failures.length > 0) {
    console.error("Failed checks:");
    for (const failure of failures) {
      console.error(`- ${failure.name}: ${failure.error?.message || failure.error}`);
    }
    process.exitCode = 1;
  }
}

await main().catch((error) => {
  console.error(`[FATAL] Smoke test crashed: ${error?.stack || error}`);
  process.exitCode = 1;
});
