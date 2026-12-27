import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { createVisionReader } from "./medication-station-vision";

test("multi-image vision reads each crop independently and rejects invalid source references", async () => {
  const requests: Record<string, unknown>[] = [];
  let sourceImage: number | undefined = 1;
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push(JSON.parse(raw));
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        object: "response",
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  packages: [
                    {
                      sourceImage,
                      name: "Test",
                      strength: "2,5 mg",
                      form: "",
                      manufacturer: "",
                      visibleText: "Test 2,5 mg",
                      confidence: 0.99,
                      readable: true,
                    },
                  ],
                  note: "Teilweise lesbar",
                }),
              },
            ],
          },
        ],
      })
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const previous = process.env.OPENAI_BASE_URL;
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}`;
  try {
    const read = createVisionReader("local-test-only", "gpt-6-astra");
    const images = [
      "data:image/jpeg;base64,AA==",
      "data:image/png;base64,AQ==",
    ];
    const result = await read(images, new AbortController().signal);
    assert.equal(
      result.packages[0].readable,
      false,
      "missing form must not be silently inferred"
    );
    assert.equal(result.packages[0].sourceImage, 1);
    const input = requests[0].input as Array<{
      content: Array<Record<string, unknown>>;
    }>;
    assert.deepEqual(
      input[0].content
        .filter((c) => c.type === "input_image")
        .map((c) => c.image_url),
      images
    );
    assert.equal(requests[0].store, false);
    assert.equal(JSON.stringify(requests[0]).includes("medicineId"), false);
    for (sourceImage of [2, undefined])
      await assert.rejects(
        read(images, new AbortController().signal),
        /INVALID_SOURCE_IMAGE/
      );
    await assert.rejects(
      read([], new AbortController().signal),
      /INVALID_IMAGE_COUNT/
    );
  } finally {
    if (previous === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = previous;
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve()))
    );
  }
});
