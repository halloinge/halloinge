import type { VoiceChatController } from "../Wrapper/GlobalProvider";
export type MedicationChatStatusMode =
  | "ready"
  | "talking"
  | "listening"
  | "waiting"
  | "done";

const MODES: MedicationChatStatusMode[] = [
  "ready",
  "talking",
  "listening",
  "waiting",
  "done",
];

function isMedicationChatStatusMode(
  value: unknown
): value is MedicationChatStatusMode {
  return (
    typeof value === "string" &&
    MODES.includes(value as MedicationChatStatusMode)
  );
}

export function getMedicationChatStatusMode(
  controller: VoiceChatController,
  override?: unknown
): MedicationChatStatusMode {
  if (isMedicationChatStatusMode(override)) {
    return override;
  }

  if (controller.conclusion) {
    return "done";
  }

  if (controller.isPlayingAudio) {
    return "talking";
  }

  if (controller.isWaiting || controller.isConnecting) {
    return "waiting";
  }

  if (controller.isRecording) {
    return "listening";
  }

  return "ready";
}
