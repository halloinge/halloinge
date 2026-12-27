import assert from "node:assert/strict";
import test from "node:test";
import {
  createDesktopReleaseService,
  DesktopReleaseError,
} from "./desktop-releases";

test("downloads only an allowlisted latest-release asset through GitHub", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const assetApiUrl =
    "https://api.github.com/repos/halloinge/halloinge/releases/assets/123";
  const service = createDesktopReleaseService({
    accessToken: "server-token",
    fetchImpl: async (input, init) => {
      const url = String(input);
      requests.push({ url, init });
      if (url.endsWith("/releases/latest")) {
        return Response.json({
          assets: [
            { name: "AvatarMediKi-windows-x64.exe", url: assetApiUrl },
            { name: "not-allowlisted.exe", url: `${assetApiUrl}4` },
          ],
        });
      }
      return new Response("installer", {
        status: 206,
        headers: { "content-range": "bytes 0-8/9" },
      });
    },
  });

  const result = await service.download("windows", { range: "bytes=0-8" });

  assert.equal(result.filename, "AvatarMediKi-windows-x64.exe");
  assert.equal(result.response.status, 206);
  assert.deepEqual(
    requests.map((request) => request.url),
    [
      "https://api.github.com/repos/halloinge/halloinge/releases/latest",
      assetApiUrl,
    ],
  );
  const releaseHeaders = new Headers(requests[0]?.init?.headers);
  const downloadHeaders = new Headers(requests[1]?.init?.headers);
  assert.equal(releaseHeaders.get("authorization"), "Bearer server-token");
  assert.equal(downloadHeaders.get("accept"), "application/octet-stream");
  assert.equal(downloadHeaders.get("range"), "bytes=0-8");
});

test("rejects unknown asset names without calling GitHub", async () => {
  let requests = 0;
  const service = createDesktopReleaseService({
    accessToken: "server-token",
    fetchImpl: async () => {
      requests += 1;
      return Response.json({ assets: [] });
    },
  });

  await assert.rejects(
    () => service.download("../../secret"),
    (error: unknown) =>
      error instanceof DesktopReleaseError && error.status === 404,
  );
  assert.equal(requests, 0);
});

test("downloads the allowlisted Android APK", async () => {
  const assetApiUrl =
    "https://api.github.com/repos/halloinge/halloinge/releases/assets/789";
  const service = createDesktopReleaseService({
    accessToken: "server-token",
    fetchImpl: async (input) => {
      if (String(input).endsWith("/releases/latest")) {
        return Response.json({
          assets: [{ name: "AvatarMediKi-android.apk", url: assetApiUrl }],
        });
      }
      return new Response("apk", { status: 200 });
    },
  });

  const result = await service.download("android");

  assert.equal(result.filename, "AvatarMediKi-android.apk");
  assert.equal(await result.response.text(), "apk");
});

test("downloads only allowlisted automatic-update files", async () => {
  const requests: string[] = [];
  const updateApiUrl =
    "https://api.github.com/repos/halloinge/halloinge/releases/assets/456";
  const service = createDesktopReleaseService({
    accessToken: "server-token",
    fetchImpl: async (input) => {
      const url = String(input);
      requests.push(url);
      if (url.endsWith("/releases/latest")) {
        return Response.json({
          assets: [
            { name: "latest.yml", url: updateApiUrl },
            { name: "malicious.yml", url: `${updateApiUrl}7` },
          ],
        });
      }
      return new Response("version: 1.2.3", { status: 200 });
    },
  });

  const result = await service.downloadUpdate("latest.yml");

  assert.equal(result.filename, "latest.yml");
  assert.equal(await result.response.text(), "version: 1.2.3");
  assert.deepEqual(requests, [
    "https://api.github.com/repos/halloinge/halloinge/releases/latest",
    updateApiUrl,
  ]);
  await assert.rejects(
    () => service.downloadUpdate("malicious.yml"),
    (error: unknown) =>
      error instanceof DesktopReleaseError && error.status === 404,
  );
});

test("reports a missing release without exposing GitHub details", async () => {
  const service = createDesktopReleaseService({
    accessToken: "",
    fetchImpl: async () => new Response(null, { status: 404 }),
  });

  await assert.rejects(
    () => service.download("macos"),
    (error: unknown) =>
      error instanceof DesktopReleaseError &&
      error.status === 503 &&
      /noch keine App-Version/.test(error.message),
  );
});
