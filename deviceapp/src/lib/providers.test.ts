/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_PROVIDER_COLOR, providersFromSnapshot } from "./providers";

test("normalizes safe providers without exposing a phone number", () => {
  assert.deepEqual(
    providersFromSnapshot([
      {
        id: "550E8400-E29B-41D4-A716-446655440000",
        name: "  Hausarztpraxis am Markt  ",
        category: " Hausarztpraxis ",
        color: "#b85c38",
        phoneNumber: "+49345123456",
        openingHours: " Mo–Fr: 08:00–12:00 Uhr ",
        address: " Markt 1, Halle ",
      },
      { id: "not-a-uuid", name: "Ungültig" },
    ]),
    [
      {
        id: "550e8400-e29b-41d4-a716-446655440000",
        name: "Hausarztpraxis am Markt",
        category: "Hausarztpraxis",
        color: "#B85C38",
        openingHours: "Mo–Fr: 08:00–12:00 Uhr",
        address: "Markt 1, Halle",
      },
    ],
  );
});

test("uses the familiar green for snapshots without a provider color", () => {
  const [provider] = providersFromSnapshot([
    {
      id: "550e8400-e29b-41d4-a716-446655440001",
      name: "Apotheke am Markt",
      category: "Apotheke",
      openingHours: "Mo–Fr: 08:00–18:00 Uhr",
    },
  ]);

  assert.equal(provider?.color, DEFAULT_PROVIDER_COLOR);
});
