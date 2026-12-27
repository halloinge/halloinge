import test from "node:test";
import assert from "node:assert/strict";
import { resolveKeyboardMode, validKeyboardPreference } from "./keyboardMode";

test("automatic defaults distinguish web, Balena and Android", () => {
  assert.equal(resolveKeyboardMode("auto", false, "Mozilla Windows Chrome"), "web");
  assert.equal(resolveKeyboardMode("auto", false, "Mozilla Linux Electron"), "web");
  assert.equal(resolveKeyboardMode("auto", true, "Mozilla Linux Electron"), "system");
  assert.equal(resolveKeyboardMode("auto", false, "Mozilla Android Chrome"), "system");
});
test("explicit preference overrides every platform without mixing modes", () => {
  for (const native of [true, false]) for (const ua of ["Android", "Chrome"]) {
    assert.equal(resolveKeyboardMode("web", native, ua), "web");
    assert.equal(resolveKeyboardMode("system", native, ua), "system");
  }
  for (const value of [null, "", "both", {}, false]) assert.equal(validKeyboardPreference(value), false);
});
