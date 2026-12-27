import assert from "node:assert/strict";
import test from "node:test";
import type { VoiceChatController } from "../Wrapper/GlobalProvider";
import { getMedicationChatStatusMode } from "./medicationChatState";
const controller = (patch: Partial<VoiceChatController>) =>
  ({ ...patch } as VoiceChatController);
test("speaker indicator follows actual playback rather than a pending response or old subtitle", () => {
  assert.equal(
    getMedicationChatStatusMode(
      controller({ isPlayingAudio: true, isWaiting: true })
    ),
    "talking"
  );
  assert.equal(
    getMedicationChatStatusMode(
      controller({ lastAiText: "Old subtitle", isWaiting: true })
    ),
    "waiting"
  );
  assert.equal(
    getMedicationChatStatusMode(
      controller({ lastAiText: "Old subtitle", isRecording: true })
    ),
    "listening"
  );
  assert.equal(
    getMedicationChatStatusMode(
      controller({ isRecording: true, isSpeaking: true })
    ),
    "listening"
  );
  assert.equal(
    getMedicationChatStatusMode(controller({ conclusion: "Fertig" })),
    "done"
  );
});
