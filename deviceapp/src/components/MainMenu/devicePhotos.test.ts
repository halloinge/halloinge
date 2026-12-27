/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { loadDevicePhotos } from "./devicePhotos";

test("loads paired-device photos and videos through the same-origin companion proxy", async (t) => {
  const credential = {
    deviceApiKey: "test-device-key",
    deviceId: "test-device",
    pairedAt: "2026-09-06T00:00:00.000Z",
  };
  const signal = new AbortController().signal;
  const requests: Array<{ url: unknown; init?: RequestInit }> = [];
  const media = [
    { id: "photo-1", caption: "IMG_1234", description: "Im Garten", contentType: "image/jpeg", size: 10 },
    { id: "video-1", caption: "VID_1234", description: "Sommerfest", contentType: "video/mp4", size: 10 },
    { id: "legacy-photo", caption: "IMG_5678.jpg", description: undefined, contentType: "image/jpeg", size: 10 },
    { id: "legacy-video", caption: "VID_5678.mp4", description: "", contentType: "video/mp4", size: 10 },
  ];
  const createdBlobs: Blob[] = [];
  t.mock.method(URL, "createObjectURL", (blob: Blob) => {
    createdBlobs.push(blob);
    return `blob:media-${createdBlobs.length}`;
  });
  t.mock.method(globalThis, "fetch", async (url: unknown, init?: RequestInit) => {
    requests.push({ url, init });
    if (url === "/api/proxy/devices/photos") {
      return Response.json({ results: media });
    }
    const item = media.find((item) => url === `/api/proxy/devices/photos/${item.id}`);
    assert.ok(item, `Unexpected photo request: ${String(url)}`);
    return new Response("media-data", {
      headers: { "content-type": item.contentType },
    });
  });

  const photos = await loadDevicePhotos(credential, signal);

  assert.deepEqual(photos, media.map((item, index) => ({
    id: item.id,
    src: `blob:media-${index + 1}`,
    title: item.description || `${item.contentType.startsWith("video/") ? "Video" : "Foto"} ${index + 1}`,
    description: item.description || "",
    alt: item.description || `${item.contentType.startsWith("video/") ? "Video" : "Foto"} aus der persönlichen Galerie.`,
    contentType: item.contentType,
  })));
  assert.equal(requests.length, 5);
  for (const { init } of requests) {
    assert.deepEqual(init?.headers, { "x-device-key": credential.deviceApiKey });
    assert.equal(init?.signal, signal);
    assert.equal(init?.cache, "no-store");
  }
  assert.deepEqual(createdBlobs.map((blob) => blob.type), ["image/jpeg", "video/mp4", "image/jpeg", "video/mp4"]);
  assert.equal(await createdBlobs[0].text(), "media-data");
});
