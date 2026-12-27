/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { normalizedCallContacts } from "./contacts";

test("normalizes synchronized call contacts", () => {
  assert.deepEqual(
    normalizedCallContacts([
      { id: " user-1 ", name: " Anna ", image: " https://example.com/a.jpg " },
      { id: "user-1", name: "Duplicate" },
      { id: "user-2", name: " Ben " },
      { id: "", name: "Invalid" },
    ]),
    [
      { id: "user-1", kind: "memo", name: "Anna", image: "https://example.com/a.jpg" },
      { id: "user-2", kind: "memo", name: "Ben" },
    ],
  );
});

test("returns an empty contact list for malformed settings", () => {
  assert.deepEqual(normalizedCallContacts(null), []);
  assert.deepEqual(normalizedCallContacts({ contacts: [] }), []);
});
