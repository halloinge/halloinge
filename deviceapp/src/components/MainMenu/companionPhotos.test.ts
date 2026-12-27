/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  companionPhotoAccess,
  loadCompanionPhotos,
  resolveCompanionApiUrl,
  revokeCompanionPhotoUrls,
} from "./companionPhotos";

test("resolves configured API URLs and safe socket-origin fallbacks", () => {
  assert.equal(
    resolveCompanionApiUrl({
      configuredApiUrl: "https://companion.example/base/",
      companionDeviceSocketUrl: "",
      browserLocation: "https://device.example/menu/photos",
    }),
    "https://companion.example/base"
  );
  assert.equal(
    resolveCompanionApiUrl({
      configuredApiUrl: "",
      companionDeviceSocketUrl:
        "wss://companion.example/ws/devices?token=secret",
      browserLocation: "https://device.example/menu/photos",
    }),
    "https://companion.example"
  );
  assert.equal(
    resolveCompanionApiUrl({
      configuredApiUrl: "file:///tmp/photos",
      companionDeviceSocketUrl: "",
      browserLocation: "https://device.example/menu/photos",
    }),
    null
  );
  assert.equal(
    companionPhotoAccess({
      configuredApiUrl: "https://companion.example",
      companionDeviceSocketUrl: "",
      browserLocation: "https://device.example/menu/photos",
      deviceId: "avatar-1",
      token: "",
    }),
    null
  );
});

test("loads the list and image blobs with the device token header", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = async (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    if (requests.length === 1) {
      return new Response(
        JSON.stringify({
          results: [
            {
              id: "photo-1",
              caption: "IMG_1234",
              description: "Unser Garten",
              createdAt: "2026-07-12T10:00:00.000Z",
              urls: {
                original:
                  "/v1/companion/device-content/avatar-1/photos/photo-1",
                thumbnail:
                  "/v1/companion/device-content/avatar-1/photos/photo-1/thumbnail",
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(new Blob(["jpeg-data"], { type: "image/jpeg" }), {
      status: 200,
      headers: { "Content-Type": "image/jpeg" },
    });
  };

  const photos = await loadCompanionPhotos(
    {
      apiUrl: "https://companion.example",
      deviceId: "avatar mediki/1",
      token: "device-token",
    },
    {
      fetchImpl,
      createObjectUrl: () => "blob:companion-photo-1",
    }
  );

  assert.deepEqual(photos, [
    {
      id: "photo-1",
      src: "blob:companion-photo-1",
      title: "Unser Garten",
      description: "Unser Garten",
      alt: "Unser Garten",
      contentType: "image/jpeg",
    },
  ]);
  assert.equal(
    requests[0].url,
    "https://companion.example/v1/companion/device-content/avatar%20mediki%2F1/photos"
  );
  assert.equal(
    requests[1].url,
    "https://companion.example/v1/companion/device-content/avatar-1/photos/photo-1/thumbnail"
  );
  for (const request of requests) {
    assert.deepEqual(request.init?.headers, {
      "X-Device-Token": "device-token",
    });
    assert.equal(request.init?.redirect, "error");
    assert.equal(request.url.includes("device-token"), false);
  }
});

test("loads supported videos from their original media URL", async () => {
  const requestedUrls: string[] = [];
  const photos = await loadCompanionPhotos(
    {
      apiUrl: "https://companion.example",
      deviceId: "avatar-1",
      token: "device-token",
    },
    {
      fetchImpl: async (url) => {
        requestedUrls.push(url);
        if (requestedUrls.length === 1) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: "video-1",
                  caption: "VID_1234",
                  description: "Sommerfest",
                  contentType: "video/mp4",
                  urls: {
                    original: "/media/video-1",
                    thumbnail: "/media/video-1/poster",
                  },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(new Blob(["video-data"], { type: "video/mp4" }), {
          status: 200,
          headers: { "Content-Type": "video/mp4" },
        });
      },
      createObjectUrl: () => "blob:companion-video-1",
    },
  );

  assert.deepEqual(photos, [
    {
      id: "video-1",
      src: "blob:companion-video-1",
      title: "Sommerfest",
      description: "Sommerfest",
      alt: "Sommerfest",
      contentType: "video/mp4",
    },
  ]);
  assert.equal(requestedUrls[1], "https://companion.example/media/video-1");
});

test("bounds concurrent thumbnail downloads", async () => {
  let activeDownloads = 0;
  let maximumConcurrentDownloads = 0;
  let objectUrlNumber = 0;
  const results = Array.from({ length: 10 }, (_, index) => ({
    id: `photo-${index}`,
    caption: `IMG_${index}.jpg`,
    urls: {
      original: `/photos/${index}/original`,
      thumbnail: `/photos/${index}/thumbnail`,
    },
  }));

  const photos = await loadCompanionPhotos(
    {
      apiUrl: "https://companion.example",
      deviceId: "avatar-1",
      token: "device-token",
    },
    {
      fetchImpl: async (url) => {
        if (url.endsWith("/photos")) {
          return new Response(JSON.stringify({ results }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        activeDownloads += 1;
        maximumConcurrentDownloads = Math.max(
          maximumConcurrentDownloads,
          activeDownloads
        );
        await new Promise((resolve) => setTimeout(resolve, 5));
        activeDownloads -= 1;
        return new Response(new Blob(["jpeg-data"], { type: "image/jpeg" }), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      },
      createObjectUrl: () => `blob:photo-${objectUrlNumber++}`,
    }
  );

  assert.equal(photos.length, 10);
  assert.equal(photos[0].description, "");
  assert.equal(photos[0].title, "Foto 1");
  assert.equal(photos[0].alt, "Foto aus der persönlichen Galerie.");
  assert.equal(maximumConcurrentDownloads, 4);
});

test("does not send the device token to cross-origin content URLs", async () => {
  const requestedUrls: string[] = [];
  await assert.rejects(
    loadCompanionPhotos(
      {
        apiUrl: "https://companion.example",
        deviceId: "avatar-1",
        token: "device-token",
      },
      {
        fetchImpl: async (url) => {
          requestedUrls.push(url);
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: "unsafe",
                  caption: "",
                  urls: { original: "https://attacker.example/photo.jpg" },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        },
        createObjectUrl: () => "blob:should-not-exist",
      }
    ),
    /could be loaded/i
  );
  assert.deepEqual(requestedUrls, [
    "https://companion.example/v1/companion/device-content/avatar-1/photos",
  ]);
});

test("handles empty galleries and releases generated object URLs", async () => {
  const photos = await loadCompanionPhotos(
    {
      apiUrl: "https://companion.example",
      deviceId: "avatar-1",
      token: "device-token",
    },
    {
      fetchImpl: async () =>
        new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    }
  );
  assert.deepEqual(photos, []);

  const revoked: string[] = [];
  revokeCompanionPhotoUrls(
    [
      {
        id: "one",
        src: "blob:one",
        title: "One",
        alt: "One",
        contentType: "image/jpeg",
      },
    ],
    (url) => revoked.push(url)
  );
  assert.deepEqual(revoked, ["blob:one"]);
});
