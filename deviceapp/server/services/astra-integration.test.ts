import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";

// All provider requests go to a local HTTP stub; no paid API calls.
test("Astra video and package requests preserve their output contracts", async () => {
  const requests: Array<{ path: string; body: Record<string, unknown> }> = [];
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push({ path: req.url!, body: JSON.parse(raw) });
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify(
        req.url === "/chat/completions"
          ? {
              model: "gpt-6-astra",
              choices: [
                {
                  message: {
                    content: '{"fallDetected":false,"probability":0}',
                  },
                  finish_reason: "stop",
                },
              ],
              usage: {
                prompt_tokens: 1000,
                completion_tokens: 100,
                total_tokens: 1100,
              },
            }
          : {
              object: "response",
              status: "completed",
              output: [
                {
                  type: "message",
                  content: [
                    {
                      type: "output_text",
                      text: '{"packages":[],"note":"Keine Packung"}',
                    },
                  ],
                },
              ],
            }
      )
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const previous = {
    key: process.env.OPENAI_API_KEY,
    url: process.env.OPENAI_BASE_URL,
    model: process.env.OPENAI_ANALYSIS_MODEL,
  };
  process.env.OPENAI_API_KEY = "local-test";
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${address.port}`;
  process.env.OPENAI_ANALYSIS_MODEL = "gpt-6-astra";
  try {
    const { analyzeVideo } = await import("./gpt-analyzer.js");
    const result = await analyzeVideo({
      detect: "fall",
      images: ["data:image/jpeg;base64,AA=="],
    });
    assert.equal(result?.fallDetected, false);
    assert.equal(
      (result?.aiUsage as { cost: { totalUsd: number } }).cost.totalUsd,
      0.015
    );
    const { createVisionReader } = await import(
      "./medication-station-vision.js"
    );
    const packages = await createVisionReader("local-test", "gpt-6-astra")(
      "data:image/jpeg;base64,AA==",
      new AbortController().signal
    );
    assert.deepEqual(packages.packages, []);
    assert.equal(requests[0].body.model, "gpt-6-astra");
    assert.equal(requests[0].body.reasoning_effort, "low");
    assert.equal(requests[0].body.max_completion_tokens, 4096);
    assert.equal(requests[1].body.model, "gpt-6-astra");
    assert.deepEqual(requests[1].body.reasoning, { effort: "low" });
    assert.equal(requests[1].body.max_output_tokens, 4096);
    for (const { body } of requests) {
      assert.equal(body.store, false);
      assert.equal(body.temperature, undefined);
    }
  } finally {
    for (const [name, value] of Object.entries({
      OPENAI_API_KEY: previous.key,
      OPENAI_BASE_URL: previous.url,
      OPENAI_ANALYSIS_MODEL: previous.model,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});
