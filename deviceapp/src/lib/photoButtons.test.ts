import test from "node:test";
import assert from "node:assert/strict";
import { executePhotoAction, photoButtons } from "./photoButtons";
import { configuredControllerSettings } from "./controllerInput";

const choices = [
  { action: "call", target: "anna", name: "Anna" },
  { action: "radio", target: "wdr-2", name: "WDR 2" },
  { action: "photos", name: "Album" },
] as const;

test("fixed photo buttons are retained in order and reject untrusted content", () => {
  assert.deepEqual(configuredControllerSettings({ photoButtons: choices }).photoButtons, choices);
  assert.equal(photoButtons.safeParse([...choices, ...choices]).success, false);
  for (const change of [{ action: "open" }, { image: "https://example.org" }, { target: "tel:123" }]) {
    assert.equal(photoButtons.safeParse([{ ...choices[0], ...change }]).success, false);
  }
});

test("photo buttons resolve live targets, never call a removed contact or start hidden apps", async () => {
  const events: string[] = [];
  const ctx = {
    enabled: ["photos", "call", "radio"],
    contacts: [{ id: "anna" }], stations: [{ id: "wdr-2" }], busy: false,
    startCall: async (id: string) => { events.push(id); return true; },
    startRadio: async (id: string) => { events.push(id); return { ok: true }; },
    navigate: (id: string) => events.push(id),
  };
  for (const button of choices) assert.equal(await executePhotoAction(button, ctx), true);
  assert.equal(await executePhotoAction(choices[0], { ...ctx, contacts: [] }), false);
  assert.equal(await executePhotoAction(choices[1], { ...ctx, stations: [] }), false);
  assert.equal(await executePhotoAction(choices[2], { ...ctx, enabled: [] }), false);
  assert.equal(await executePhotoAction(choices[0], { ...ctx, busy: true }), false);
  assert.deepEqual(events, ["anna", "wdr-2", "radio-play", "photos"]);
});
