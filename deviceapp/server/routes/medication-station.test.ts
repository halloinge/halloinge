import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { registerMedicationStationRoutes } from "./medication-station";
async function server(
  options: Parameters<typeof registerMedicationStationRoutes>[1],
  run: (url: string) => Promise<void>
) {
  const app = express();
  registerMedicationStationRoutes(app, options);
  const s = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => s.once("listening", resolve));
  const address = s.address();
  assert.ok(address && typeof address !== "string");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      s.close((e) => (e ? reject(e) : resolve()))
    );
  }
}
const body = { image: "data:image/jpeg;base64,AA==", frameId: 123 };
const post = (url: string, data: unknown = body, headers = {}) =>
  fetch(`${url}/api/medication-station/packages`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(data),
  });
test("missing key is reported, no recognition is fabricated", async () =>
  server({ reader: null }, async (url) => {
    assert.equal(
      (await (await fetch(`${url}/api/medication-station/config`)).json())
        .packageRecognition,
      false
    );
    assert.equal((await post(url)).status, 503);
  }));
test("rejects external URLs, malformed images, extra keys and oversized input", async () =>
  server(
    {
      reader: async () => {
        throw new Error("must not execute");
      },
    },
    async (url) => {
      for (const data of [
        { image: "https://example.com/pill.jpg", frameId: 1 },
        { ...body, frameId: -1 },
        { ...body, extra: true },
        { ...body, image: "data:image/jpeg;base64," + "A".repeat(3_000_001) },
      ])
        assert.equal((await post(url, data)).status, 400);
    }
  ));
test("successful result retains frame ID and rate-limits repeats", async () =>
  server(
    { reader: async () => ({ packages: [], note: "Keine Packung sichtbar." }) },
    async (url) => {
      const result = await post(url);
      assert.equal(result.status, 200);
      assert.equal((await result.json()).frameId, 123);
      assert.equal((await post(url)).status, 429);
    }
  ));
test("cross-site calls never reach billed analysis", async () =>
  server(
    {
      reader: async () => {
        throw new Error("must not execute");
      },
    },
    async (url) => {
      assert.equal(
        (await post(url, body, { "sec-fetch-site": "cross-site" })).status,
        403
      );
    }
  ));
test("provider errors disclose no internals or invented result", async () =>
  server(
    {
      reader: async () => {
        throw new Error("secret provider detail");
      },
    },
    async (url) => {
      const result = await post(url);
      assert.equal(result.status, 502);
      assert.ok(!(await result.text()).includes("secret provider detail"));
    }
  ));

test("accepts up to three local crops and preserves their order", async () =>
  server(
    {
      reader: async (images) => {
        assert.deepEqual(images, [body.image, "data:image/png;base64,AQ=="]);
        return { packages: [], note: "Keine Packung" };
      },
    },
    async (url) => {
      const response = await post(url, {
        images: [body.image, "data:image/png;base64,AQ=="],
        frameId: 124,
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).frameId, 124);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
  ));
test("batch cannot bypass URL, count, exclusive-input or total-size limits", async () =>
  server(
    {
      reader: async () => {
        throw new Error("must not execute");
      },
    },
    async (url) => {
      for (const data of [
        { images: [], frameId: 1 },
        { ...body, images: [body.image] },
        { images: Array(4).fill(body.image), frameId: 1 },
        { images: ["https://example.com/a.png"], frameId: 1 },
        {
          images: Array(3).fill(
            "data:image/jpeg;base64," + "A".repeat(2_000_000)
          ),
          frameId: 1,
        },
      ])
        assert.equal((await post(url, data)).status, 400);
    }
  ));
