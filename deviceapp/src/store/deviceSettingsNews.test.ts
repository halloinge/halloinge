/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import { newsFromResponse } from "./deviceSettingsApi";

test("accepts sanitized news and drops malformed articles", () => {
  const result = newsFromResponse({
    updatedAt: "2026-09-04T10:00:00.000Z",
    sources: [
      {
        id: "tagesschau",
        name: "Tagesschau",
        description: "Aktuelle Nachrichten",
        color: "#1455A0",
      },
    ],
    articles: [
      {
        id: "a".repeat(32),
        sourceId: "tagesschau",
        sourceName: "Tagesschau",
        title: "Eine Meldung",
        summary: "Der kurze Meldungstext.",
        content: ["Erster Absatz.", 42, "", "Letzter Absatz."],
        imageUrl: "javascript:alert(1)",
        contentKind: "article",
        publishedAt: "2026-09-04T09:30:00.000Z",
        url: "https://www.tagesschau.de/inland/beispiel-100.html",
      },
      {
        id: "invalid",
        sourceId: "tagesschau",
        sourceName: "Tagesschau",
        title: "Unsicher",
        summary: "Wird verworfen.",
        publishedAt: null,
        url: "javascript:alert(1)",
      },
    ],
    unavailableSourceIds: [],
  });

  assert.equal(result?.articles.length, 1);
  assert.equal(result?.articles[0].title, "Eine Meldung");
  assert.deepEqual(result?.articles[0].content, ["Erster Absatz.", "Letzter Absatz."]);
  assert.equal(result?.articles[0].imageUrl, undefined);
  assert.equal(result?.articles[0].contentKind, "article");
});

test("rejects a malformed news envelope", () => {
  assert.equal(newsFromResponse({ updatedAt: "not-a-date" }), null);
});

test("accepts configured custom RSS sources", () => {
  const sourceId = `custom-${"b".repeat(32)}`;
  const result = newsFromResponse({
    updatedAt: "2026-09-05T06:00:00.000Z",
    sources: [
      {
        id: sourceId,
        name: "Lokale Zeitung",
        description: "Eigener RSS-Feed",
        color: "#6D5FB8",
      },
    ],
    articles: [
      {
        id: "c".repeat(32),
        sourceId,
        sourceName: "Lokale Zeitung",
        title: "Nachricht aus der Region",
        summary: "Der Meldungstext.",
        publishedAt: null,
        url: "https://lokal.example/nachricht",
      },
    ],
    unavailableSourceIds: [],
  });

  assert.equal(result?.sources[0].id, sourceId);
  assert.equal(result?.articles[0].sourceName, "Lokale Zeitung");
});
