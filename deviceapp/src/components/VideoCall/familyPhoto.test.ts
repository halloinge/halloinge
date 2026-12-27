import assert from "node:assert/strict";
import test from "node:test";
import { sendPicture } from "./useFamilyPhoto";

test("the recipient sees only the question until the leader reveals the answer", () => {
  const sent: string[] = [];
  const channel = { readyState: "open", bufferedAmount: 0, send(value: string) { sent.push(value); } } as RTCDataChannel;
  const jpeg = "data:image/jpeg;base64,/9j/AAAA";
  assert.equal(sendPicture(channel, jpeg, "Wo?"), true);
  assert.deepEqual(JSON.parse(sent[0]), { type: "family-photo.show", image: jpeg, question: "Wo?", answer: "" });
  assert.equal(sendPicture(channel, jpeg, "Wo?", "Am Meer"), true);
  assert.equal(JSON.parse(sent[1]).answer, "Am Meer");
  assert.equal(sendPicture(channel, "blob:local"), false);
  assert.equal(sendPicture(channel, jpeg + "a".repeat(42000)), false);
  assert.equal(sendPicture({ ...channel, readyState: "closed" } as RTCDataChannel, jpeg), false);
  assert.equal(sent.length, 2);
});
