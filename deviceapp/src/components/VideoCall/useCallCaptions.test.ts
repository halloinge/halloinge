import assert from "node:assert/strict";
import test from "node:test";
import { connectCaptions } from "./useCallCaptions";

class Channel extends EventTarget {
  readyState = "open";
  sent: string[] = [];
  send(data: string) { this.sent.push(data); }
  receive(enabled: unknown) {
    this.dispatchEvent(new MessageEvent("message", {
      data: JSON.stringify({ type: "captions.status", enabled, probe: true }),
    }));
  }
}
const track = { kind: "audio", readyState: "live" } as MediaStreamTrack;
class LocalRecognition {
  static current: LocalRecognition;
  processLocally = false;
  track?: MediaStreamTrack;
  aborted = false;
  onresult?: (event: { results: { transcript: string }[][] }) => void;
  start(input: MediaStreamTrack) {
    this.track = input;
    LocalRecognition.current = this;
  }
  abort() { this.aborted = true; }
}
function setup(Speech: unknown) {
  Object.defineProperty(globalThis, "window", { value: { SpeechRecognition: Speech }, configurable: true });
  const channel = new Channel();
  let current = { ready: false, peerEnabled: false, enabled: false, text: "", error: "" };
  const connection = connectCaptions(channel as unknown as RTCDataChannel, value => { current = value; });
  return { channel, connection, read: () => current };
}
test.afterEach(() => { Reflect.deleteProperty(globalThis, "window"); });

test("only the chosen remote track feeds recognition, only status reaches the peer", () => {
  const { channel, connection, read } = setup(LocalRecognition);
  channel.receive("true");
  assert.equal(read().ready, false);
  channel.receive(true);
  assert.equal(read().peerEnabled, true);
  assert.equal(read().enabled, false);
  connection.toggle(track);
  const local = LocalRecognition.current;
  assert.equal(local.track, track);
  assert.equal(local.processLocally, true);
  assert.equal(JSON.parse(channel.sent.at(-1)!).enabled, true);
  const result = local.onresult!;
  result({ results: [[{ transcript: "Erster Satz" }], [{ transcript: "Zweiter Satz" }]] });
  assert.equal(read().text, "Zweiter Satz");
  assert.equal(channel.sent.join("").includes("Satz"), false);
  connection.dispose();
  assert.equal(local.aborted, true);
  assert.equal(read().text, "");
  assert.equal(JSON.parse(channel.sent.at(-1)!).enabled, false);
  result({ results: [[{ transcript: "Verspätet" }]] });
  assert.equal(read().text, "");
});

test("incompatible engines, stale tracks or peers without status support cannot start recognition", () => {
  let started = false;
  const { channel, connection, read } = setup(class { start() { started = true; } });
  connection.toggle(track);
  assert.equal(read().enabled, false);
  channel.receive(false);
  connection.toggle({ kind: "audio", readyState: "ended" } as MediaStreamTrack);
  assert.equal(read().enabled, false);
  connection.toggle(track);
  assert.equal(started, false);
  assert.match(read().error, /Spracherkennung/);
  connection.dispose();
});

test("switching off and losing the channel both discard captions", () => {
  const { channel, connection, read } = setup(LocalRecognition);
  channel.receive(false);
  connection.toggle(track);
  connection.toggle(track);
  assert.equal(LocalRecognition.current.aborted, true);
  connection.toggle(track);
  LocalRecognition.current.onresult!({ results: [[{ transcript: "Test" }]] });
  channel.dispatchEvent(new Event("close"));
  assert.equal(LocalRecognition.current.aborted, true);
  assert.equal(read().enabled, false);
  assert.equal(read().text, "");
});
