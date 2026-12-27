/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  createHomeAssistantClient,
  normalizeHomeAssistantEntityIds,
} from "./home-assistant";

test("normalizes and bounds the Home Assistant entity allowlist", () => {
  assert.deepEqual(
    normalizeHomeAssistantEntityIds([
      " light.WOHNZIMMER ",
      "light.wohnzimmer",
      "sensor.temperatur",
      "alert.herd",
      "lock.haustuer",
      "not an entity",
    ]),
    ["light.wohnzimmer", "sensor.temperatur", "alert.herd"],
  );
});

test("returns only allowlisted and privacy-minimized entity state", async () => {
  const request: typeof fetch = async (_input, init) => {
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer secret-token",
    );
    return Response.json([
      {
        entity_id: "light.wohnzimmer",
        state: "on",
        attributes: {
          friendly_name: "Wohnzimmerlicht",
          brightness: 128,
          private_notes: "must not be returned",
        },
      },
      {
        entity_id: "lock.haustuer",
        state: "unlocked",
        attributes: { friendly_name: "Haustür" },
      },
    ]);
  };
  const client = createHomeAssistantClient(
    {
      apiUrl: "http://homeassistant.local:8123",
      accessToken: "secret-token",
      entityIds: ["light.wohnzimmer", "sensor.temperatur"],
    },
    request,
  );

  const snapshot = await client.snapshot();
  assert.equal(snapshot.configured, true);
  assert.equal(snapshot.connected, true);
  assert.deepEqual(snapshot.entities[0], {
    id: "light.wohnzimmer",
    domain: "light",
    name: "Wohnzimmerlicht",
    state: "on",
    stateLabel: "An",
    detail: "50 % Helligkeit",
    available: true,
    actions: ["turn_off"],
  });
  assert.equal(snapshot.entities[1].available, false);
  assert.equal(JSON.stringify(snapshot).includes("private_notes"), false);
  assert.equal(JSON.stringify(snapshot).includes("lock.haustuer"), false);
});

test("maps an allowlisted action to a fixed Home Assistant service", async () => {
  let requestedUrl = "";
  let requestedBody = "";
  const request: typeof fetch = async (input, init) => {
    requestedUrl = String(input);
    requestedBody = String(init?.body || "");
    return Response.json([]);
  };
  const client = createHomeAssistantClient(
    {
      apiUrl: "http://homeassistant.local:8123",
      accessToken: "secret-token",
      entityIds: ["cover.schlafzimmer"],
    },
    request,
  );

  await client.execute("cover.schlafzimmer", "open");
  assert.equal(
    requestedUrl,
    "http://homeassistant.local:8123/api/services/cover/open_cover",
  );
  assert.equal(requestedBody, '{"entity_id":"cover.schlafzimmer"}');
  await assert.rejects(
    () => client.execute("cover.schlafzimmer", "turn_on"),
    /nicht erlaubt/,
  );
  await assert.rejects(
    () => client.execute("cover.unbekannt", "open"),
    /nicht freigegeben/,
  );
});

test("projects and acknowledges an allowlisted Home Assistant alert", async () => {
  const requests: Array<{ url: string; body: string }> = [];
  const request: typeof fetch = async (input, init) => {
    requests.push({ url: String(input), body: String(init?.body || "") });
    if (!init?.method) {
      return Response.json([
        {
          entity_id: "alert.herd",
          state: "on",
          attributes: {
            friendly_name: "Bitte den Herd prüfen",
            untrusted_detail: "must not be returned",
          },
        },
      ]);
    }
    return Response.json([]);
  };
  const client = createHomeAssistantClient(
    {
      apiUrl: "http://homeassistant.local:8123",
      accessToken: "secret-token",
      entityIds: ["alert.herd"],
    },
    request,
  );

  assert.deepEqual((await client.snapshot()).entities[0], {
    id: "alert.herd",
    domain: "alert",
    name: "Bitte den Herd prüfen",
    state: "on",
    stateLabel: "Warnung aktiv",
    detail: "Bitte prüfen Sie die Situation.",
    available: true,
    actions: ["acknowledge"],
  });

  await client.execute("alert.herd", "acknowledge");
  assert.deepEqual(requests.at(-1), {
    url: "http://homeassistant.local:8123/api/services/alert/turn_off",
    body: '{"entity_id":"alert.herd"}',
  });
  await assert.rejects(
    () => client.execute("alert.herd", "turn_off"),
    /nicht erlaubt/,
  );
});

test("reports an incomplete configuration without contacting Home Assistant", async () => {
  let calls = 0;
  const request: typeof fetch = async () => {
    calls += 1;
    return Response.json([]);
  };
  const client = createHomeAssistantClient(
    { apiUrl: "", accessToken: "", entityIds: [] },
    request,
  );

  assert.deepEqual(await client.snapshot(), {
    configured: false,
    connected: false,
    entities: [],
    updatedAt: null,
  });
  assert.equal(calls, 0);
});
