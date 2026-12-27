import assert from "node:assert/strict";
import test from "node:test";
import { parseDocumentSpeechText } from "./document-speech";

test("document speech accepts bounded text and rejects malformed requests", () => {
  assert.equal(parseDocumentSpeechText({ text: " Hallo Welt! " }), " Hallo Welt! ");
  assert.equal(parseDocumentSpeechText({ text: "a".repeat(1200) }).length, 1200);
  for (const body of [null, [], {}, { text: " " }, { text: 3 }, { text: "a".repeat(1201) },
    { text: "Hallo", voice: "arbitrary" }, { id: "constructor" }]) {
    assert.throws(() => parseDocumentSpeechText(body));
  }
});

test("document speech authenticates devices and never caches private document audio", async t => {
  const { default: express } = await import("express");
  const { config } = await import("../config");
  const { registerDocumentSpeechRoutes } = await import("./document-speech");
  const originalKey = config.openAi.apiKey;
  const originalUrl = config.memo.apiUrl;
  Object.defineProperty(config.openAi, "apiKey", { value: "document-test-key", configurable: true });
  Object.defineProperty(config.memo, "apiUrl", { value: "https://companion.invalid", configurable: true });
  t.after(() => {
    Object.defineProperty(config.openAi, "apiKey", { value: originalKey });
    Object.defineProperty(config.memo, "apiUrl", { value: originalUrl });
  });
  let synthesisRequests = 0;
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    if (target.startsWith("http://127.0.0.1:")) return realFetch(url, init);
    if (target.startsWith("https://companion.invalid")) return Response.json({ settings: {} });
    assert.equal(target, "https://api.openai.com/v1/audio/speech");
    synthesisRequests++;
    assert.equal(JSON.parse(String(init?.body)).input, "Ein Testdokument.");
    return new Response("fixture-mp3", { headers: { "content-type": "audio/mpeg" } });
  });
  const app = express();
  registerDocumentSpeechRoutes(app);
  app.use((error: { status?: number }, _req: import("express").Request, res: import("express").Response, _next: import("express").NextFunction) => {
    res.status(error.status || 500).end();
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address() as import("node:net").AddressInfo;
  const url = `http://127.0.0.1:${address.port}/api/documents/speech`;
  const options = { method: "POST", body: JSON.stringify({ text: "Ein Testdokument." }), headers: { "content-type": "application/json" } };
  assert.equal((await fetch(url, options)).status, 401);
  for (let repeat = 0; repeat < 2; repeat++) {
    const response = await fetch(url, { ...options, headers: { ...options.headers, "x-device-key": `avmk_${"d".repeat(64)}` } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") || "", /audio\/mpeg/);
    assert.equal(await response.text(), "fixture-mp3");
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal(synthesisRequests, 2);
  assert.equal((await fetch(url, options)).status, 401, "audio always requires pairing");
  assert.equal((await fetch(url, { ...options, body: '{"id":"unknown"}' })).status, 400);
  assert.equal((await fetch(url)).status, 405);
});
