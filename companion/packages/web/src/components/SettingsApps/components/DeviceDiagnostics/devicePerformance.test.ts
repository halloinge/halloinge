import assert from "node:assert/strict";
import test from "node:test";
import { normalizePerformance } from "./devicePerformance";

test("older devices and invalid native payloads remain unavailable", () => {
  assert.equal(normalizePerformance(undefined), null);
  assert.equal(normalizePerformance({ source: "server" }), null);
  const result = normalizePerformance({
    source: "balena",
    cpuUsagePercent: NaN,
    memoryTotalBytes: 100,
    memoryAvailableBytes: 101,
    diskTotalBytes: 0,
    temperatureCelsius: Infinity,
  });
  assert.equal(result?.cpuUsagePercent, null);
  assert.equal(result?.memoryAvailableBytes, null);
  assert.equal(result?.diskTotalBytes, null);
  assert.equal(result?.temperatureCelsius, null);
});

test("zero use and fully occupied storage are valid measurements", () => {
  const result = normalizePerformance({
    source: "balena",
    cpuUsagePercent: 0,
    memoryTotalBytes: 100,
    memoryAvailableBytes: 100,
    diskTotalBytes: 100,
    diskAvailableBytes: 0,
    uptimeSeconds: 0,
  });
  assert.equal(result?.cpuUsagePercent, 0);
  assert.equal(result?.memoryAvailableBytes, 100);
  assert.equal(result?.diskAvailableBytes, 0);
  assert.equal(result?.uptimeSeconds, 0);
});

test("CPU identity is bounded and older device payloads retain total RAM", () => {
  const result = normalizePerformance({ source: "native", cpuModel: " x ".repeat(200), cpuArchitecture: 64, memoryTotalBytes: 8 * 1024 ** 3 });
  assert.equal(result?.cpuModel?.length, 160);
  assert.equal(result?.cpuArchitecture, null);
  assert.equal(result?.memoryTotalBytes, 8 * 1024 ** 3);
  assert.equal(result?.memoryAvailableBytes, null);
  assert.equal(normalizePerformance({ source: "balena" })?.cpuModel, null);
});
