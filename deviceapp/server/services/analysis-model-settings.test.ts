import test from "node:test";
import assert from "node:assert/strict";
import { config } from "../config.js";
import { patientAnalysisModel } from "./analysis-model-settings.js";
test("uses authenticated per-patient choices, refreshes changes and preserves server defaults", async () => {
  const previous = { fetch: globalThis.fetch, url: config.memo.apiUrl };
  Object.defineProperty(config.memo, "apiUrl", { value: "https://companion.invalid/v1", configurable: true });
  const key = `avmk_${"a".repeat(64)}`;
  let choices: Record<string, string> = {
    deviceVideo: "gpt-6-astra",
    packages: "gpt-5.4",
  };
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://companion.invalid/v1/devices/me");
    assert.equal(new Headers(options?.headers).get("x-device-key"), key);
    return Response.json({ settings: { analysisModels: choices } });
  };
  try {
    assert.equal(await patientAnalysisModel(key, "deviceVideo"), "gpt-6-astra");
    assert.equal(await patientAnalysisModel(key, "packages"), "gpt-5.4");
    choices = { deviceVideo: "default" };
    assert.equal(
      await patientAnalysisModel(key, "deviceVideo"),
      config.openAi.analysisModel
    );
    choices = { deviceVideo: "gpt-4o" };
    await assert.rejects(
      patientAnalysisModel(key, "deviceVideo"),
      /Unsupported analysis model/
    );
    await assert.rejects(
      patientAnalysisModel("invalid", "deviceVideo"),
      /Invalid device key/
    );
    globalThis.fetch = async () => new Response(null, { status: 401 });
    await assert.rejects(patientAnalysisModel(key, "deviceVideo"), {
      status: 401,
    });
    assert.equal(
      await patientAnalysisModel("", "packages"),
      config.openAi.packageModel
    );
  } finally {
    globalThis.fetch = previous.fetch;
    Object.defineProperty(config.memo, "apiUrl", { value: previous.url, configurable: true });
  }
});
