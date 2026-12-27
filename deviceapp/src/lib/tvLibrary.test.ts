import test from "node:test";
import assert from "node:assert/strict";
import { loadChoices } from "./tvLibrary";

test("searched series retain a local bookmark alongside the new episode", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const latest = { id, title: "Neue Folge", url: "https://mdr-progressive.ard-mcdn.de/new.mp4" };
  const saved = { ...latest, title: "April", url: "https://mdr-progressive.ard-mcdn.de/old.mp4", position: 15 };
  const tv = { series: [{ id, channel: "MDR", topic: "Garten" }], favorites: [], links: [], editions: [latest] };
  assert.deepEqual(loadChoices(tv, () => JSON.stringify(saved)), [{ ...saved, previous: true }, latest]);
  assert.deepEqual(loadChoices(tv, () => JSON.stringify({ ...saved, url: "https://fake.ard-mcdn.de.test/movie.mp4" })), [latest]);
});

test("new programmes do not replace a previous edition in progress", () => {
  const latest = { id: "journal" as const, title: "Mai", url: "https://nrodlzdf-a.akamaihd.net/2.mp4" };
  const saved = { ...latest, title: "April", url: "https://nrodlzdf-a.akamaihd.net/1.mp4", position: 87 };
  const tv = { favorites: [latest.id], links: [], editions: [latest] };
  assert.deepEqual(loadChoices(tv, () => JSON.stringify(saved)), [{ ...saved, previous: true }, latest]);
  assert.deepEqual(loadChoices(tv, () => JSON.stringify({ ...saved, url: "https://example.org/a.mp4" })), [latest]);
  assert.equal(loadChoices(tv, () => JSON.stringify({ ...latest, position: 4 })).length, 1);
});
