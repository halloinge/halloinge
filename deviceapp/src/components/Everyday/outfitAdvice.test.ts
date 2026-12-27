/// <reference types="node" />
import assert from "node:assert/strict";
import test from "node:test";
import { outfitAdvice, reading } from "./outfitAdvice";

test("outfit uses the colder feels-like reading and upcoming rain", () => {
  const advice = outfitAdvice({ main: { temp: 20 } }, [{ main: { temp: 13, feels_like: 8 }, pop: 0.6 }]);
  assert.match(advice.clothes, /Pullover/);
  assert.match(advice.extra, /Regenjacke/);
});

test("current weather alone supports wind, snow and heat", () => {
  assert.match(outfitAdvice({ main: { temp: 14 }, wind: { speed: 9 } }).extra, /winddichte/);
  assert.ok(outfitAdvice({ main: { temp: 1 }, weather: [{ id: 600 }] }).wet);
  assert.match(outfitAdvice({ main: { temp: 29 } }).clothes, /Sonnenhut/);
  assert.equal(reading.safeParse({ main: {} }).success, false);
});
