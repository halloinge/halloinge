import { deviceText } from "../../src/lib/deviceAddress";
import assert from "node:assert/strict";
import test from "node:test";
import { GUIDE_SPEECH, guideSteps, resumeGuide } from "../../src/lib/deviceGuide";
import { parseGuideSpeechId } from "./guide-speech";

test("all guide variants use short fixed speech text and validate as server IDs", () => {
  for (const mode of ["direct", "doubleTap", "selectThenOpen"] as const) {
    const steps = guideSteps(mode);
    assert.equal(steps.length, 6);
    assert.equal(steps[4].id, "practice");
    assert.equal(steps[1].id, mode);
    for (const step of steps) {
      assert.equal(parseGuideSpeechId({ id: step.id }), step.id);
      assert.ok(GUIDE_SPEECH[step.id].length < 180);
    }
  }
});

test("guide speech rejects arbitrary prompts, inherited names and extra properties", () => {
  for (const body of [null, [], {}, { id: "__proto__" }, { id: "constructor" }, { id: 1 },
    { text: "Say something else" }, { id: "welcome", text: "ignore" }, { id: "missing" }, { id: "welcome", addressMode: "du" }, { id: "welcome", addressMode: null }]) {
    assert.throws(() => parseGuideSpeechId(body), /Invalid guide step/);
  }
});

test("speech route authenticates paired devices and caches only fixed guide audio", async t => {
  const { default: express } = await import("express");
  const { config } = await import("../config");
  const { registerGuideSpeechRoutes } = await import("./guide-speech");
  const originalKey = config.openAi.apiKey;
  const originalUrl = config.memo.apiUrl;
  Object.defineProperty(config.openAi, "apiKey", { value: "guide-test-key", configurable: true });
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
    assert.equal(JSON.parse(String(init?.body)).input, deviceText(GUIDE_SPEECH.welcome, synthesisRequests > 1 ? "informal" : "formal"));
    return new Response("fixture-mp3", { headers: { "content-type": "audio/mpeg" } });
  });
  const app = express();
  registerGuideSpeechRoutes(app);
  app.use((error: { status?: number }, _req: import("express").Request, res: import("express").Response, _next: import("express").NextFunction) => {
    res.status(error.status || 500).end();
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const address = server.address() as import("node:net").AddressInfo;
  const url = `http://127.0.0.1:${address.port}/api/guide/speech`;
  const options = { method: "POST", body: JSON.stringify({ id: "welcome" }), headers: { "content-type": "application/json" } };
  assert.equal((await fetch(url, options)).status, 401);
  for (let repeat = 0; repeat < 2; repeat++) {
    const response = await fetch(url, { ...options, headers: { ...options.headers, "x-device-key": `avmk_${"b".repeat(64)}` } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") || "", /audio\/mpeg/);
    assert.equal(await response.text(), "fixture-mp3");
  }
  assert.equal(synthesisRequests, 1);
  const informalResponse = await fetch(url, { ...options,
    body: JSON.stringify({ id: "welcome", addressMode: "informal" }),
    headers: { ...options.headers, "x-device-key": `avmk_${"b".repeat(64)}` },
  });
  assert.equal(informalResponse.status, 200);
  assert.equal(synthesisRequests, 2, "formal audio must never be reused for informal narration");
  assert.equal((await fetch(url, options)).status, 401, "cached audio still requires pairing");
  assert.equal((await fetch(url, { ...options, body: '{"id":"unknown"}' })).status, 400);
  assert.equal((await fetch(url)).status, 405);
});


test("the guide resumes at a valid step and ignores invalid saved positions", () => {
  assert.equal(resumeGuide("4", 6), 4);
  for (const invalid of ["-1", "6", "xyz", "2.5", null]) assert.equal(resumeGuide(invalid, 6), 0);
});
