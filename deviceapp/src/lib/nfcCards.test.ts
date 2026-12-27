import test from "node:test";
import assert from "node:assert/strict";
import { beginCard, type CardContext } from "./nfcCards";
import { configuredControllerSettings } from "./controllerInput";

const playlistId = "p".repeat(22);
const cards = [
  { uid: "11223344", action: "call", name: "Anna", target: "anna" },
  { uid: "11223345", action: "photos", name: "Familie" },
  { uid: "11223346", action: "app", name: "Wetter", target: "weather" },
  { uid: "11223347", action: "radio", name: "WDR", target: "wdr-2" },
  { uid: "11223348", action: "spotify", name: "Musik", target: playlistId },
] as const;

function setup() {
  const events: string[] = [];
  const context: CardContext = {
    ...configuredControllerSettings({ cards }),
    enabled: ["call", "photos", "weather", "radio", "spotify"], busy: false,
    view: "menu", navigate(view) { events.push(view); context.view = view; },
    call: { contact: null, callId: null, phase: "idle" }, contacts: [{ id: "anna" }],
    async startCall(id) {
      events.push(id);
      context.call = { contact: { id }, callId: "own-call", phase: "outgoing" };
      return true;
    },
    hangUp() { events.push("hangup"); },
    station: null, stations: [{ id: "wdr-2" }],
    async startRadio(id) { events.push(id); context.station = id; return { ok: true }; },
    stopRadio() { events.push("radio stopped"); },
    playlist: null, playlists: [{ playlistId }],
    async playPlaylist(id) { events.push(id); context.playlist = id; return { ok: true }; },
    async stopPlaylist() { events.push("music stopped"); },
  };
  return { context, events, place: (index: number) => beginCard(cards[index].uid, () => context) };
}

test("unassigned and duplicate UIDs, hidden apps and missing targets cannot trigger a card", () => {
  const { context, events, place } = setup();
  assert.deepEqual(context.cards, cards);
  assert.equal(configuredControllerSettings({ cards: [...cards, cards[0]] }).cards, undefined);
  assert.equal(beginCard("88FF2255", () => context), undefined);
  context.contacts = [];
  context.stations = [];
  context.playlists = [];
  place(0); place(3); place(4);
  context.enabled = [];
  place(2);
  context.enabled = ["photos"];
  context.busy = true;
  place(1);
  assert.deepEqual(events, []);
});

test("removal ends only the outgoing call this card started", () => {
  for (const own of [true, false]) {
    const { context, events, place } = setup();
    const card = place(0)!;
    card.observe();
    context.call.phase = "active";
    if (!own) context.call.callId = "other";
    card.release();
    card.release();
    assert.deepEqual(events, own ? ["anna", "hangup"] : ["anna"]);
  }
});

test("albums, apps and playback return to the previous view, respecting manual navigation", async () => {
  const { context, events, place } = setup();
  for (const index of [1, 2, 3, 4]) {
    const card = place(index)!;
    await new Promise(resolve => setImmediate(resolve));
    card.release();
  }
  assert.deepEqual(events, [
    "photos", "menu", "weather", "menu", "wdr-2", "radio-play", "radio stopped", "menu",
    playlistId, "spotify-play", "music stopped", "menu",
  ]);
  const card = place(1)!;
  context.view = "weather";
  card.release();
  assert.equal(context.view, "weather");
});

test("removing a card while playback loads prevents late navigation and stops the player", async () => {
  const { events, place } = setup();
  place(4)!.release();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, [playlistId, "music stopped"]);
});

test("book cards require a current title and enabled album, and close the reader on lift", () => {
  const { context, events } = setup();
  const id = "084a87ce-30d3-4163-90e0-0338b19410d2";
  const uid = "778899AB";
  context.cards = configuredControllerSettings({ cards: [{ uid, name: "Abend", action: "book", target: id }] }).cards;
  context.setBook = value => events.push(value ?? "stop");
  assert.equal(beginCard(uid, () => context), undefined);
  context.books = [{ id }];
  context.enabled = [];
  assert.equal(beginCard(uid, () => context), undefined);
  context.enabled = ["photos"];
  const card = beginCard(uid, () => context)!;
  card.release();
  assert.deepEqual(events, [id, "photos", "stop", "menu"]);
});

test("the ringing contact's card answers once and releasing only ends the matching call", () => {
  const { context, events, place } = setup();
  context.acceptCall = async () => { events.push("answered"); };
  context.call = { callId: "caller", contact: { id: "anna" }, phase: "incoming" };
  assert.equal(place(1), undefined);
  const card = place(0);
  assert.ok(card);
  context.call.phase = "connecting";
  card.release();
  card.release();
  assert.deepEqual(events, ["answered", "hangup"]);
  context.call.phase = "incoming";
  const repeat = place(0);
  context.call = { ...context.call, phase: "active", callId: "different" };
  repeat?.release();
  assert.deepEqual(events, ["answered", "hangup", "answered"]);
});

test("wrong, revoked or blocked contact cards never answer an incoming call", () => {
  const { context, events, place } = setup();
  context.acceptCall = async () => { events.push("answered"); };
  context.call = { callId: "id", contact: { id: "other" }, phase: "incoming" };
  assert.equal(place(0), undefined);
  context.call.contact = { id: "anna" };
  context.busy = true;
  assert.equal(place(0), undefined);
  context.busy = false;
  context.contacts = [];
  assert.equal(place(0), undefined);
  assert.deepEqual(events, []);
});
