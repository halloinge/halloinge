// Deliberately generous: users may need time to understand and answer a question.
export const CONVERSATION_IDLE_MS = 120_000;
export const TRANSCRIPTION_GRACE_MS = 30_000;
export const CONVERSATION_IDLE_MESSAGE =
  "Das Gespräch wurde nach einer längeren Pause beendet. Du kannst es jederzeit neu starten.";

type Clock = {
  now: () => number;
  schedule: (callback: () => void, delayMs: number) => () => void;
};

const clock: Clock = {
  now: () => Date.now(),
  schedule: (callback, delayMs) => {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

/** One monitor per connected session. Raw audio/VAD alone never renews the deadline. */
export function createConversationInactivityMonitor(
  onTimeout: () => void,
  timer: Clock = clock,
) {
  let active = true;
  let deadline = timer.now() + CONVERSATION_IDLE_MS;
  let assistantBusy = false;
  let speaking = false;
  let awaitingTranscript = false;
  let transcriptionDeadline: number | null = null;
  let cancel: (() => void) | undefined;

  const arm = () => {
    cancel?.();
    cancel = undefined;
    if (!active || assistantBusy || speaking) return;
    const dueAt = awaitingTranscript
      ? Math.max(deadline, transcriptionDeadline ?? deadline + TRANSCRIPTION_GRACE_MS)
      : deadline;
    cancel = timer.schedule(() => {
      if (!active) return;
      active = false;
      cancel = undefined;
      onTimeout();
    }, Math.max(0, dueAt - timer.now()));
  };

  const activity = () => {
    if (!active) return;
    deadline = timer.now() + CONVERSATION_IDLE_MS;
    arm();
  };

  arm();
  return {
    activity,
    setAssistantBusy(busy: boolean) {
      if (assistantBusy === busy) return;
      assistantBusy = busy;
      // Start a full answer window only after processing AND playback finish.
      if (!busy) deadline = timer.now() + CONVERSATION_IDLE_MS;
      arm();
    },
    speechStarted() {
      speaking = true;
      awaitingTranscript = true;
      arm();
    },
    speechStopped() {
      speaking = false;
      if (awaitingTranscript && transcriptionDeadline === null) {
        transcriptionDeadline = Math.max(deadline, timer.now()) + TRANSCRIPTION_GRACE_MS;
      }
      arm();
    },
    transcript(text: string, completed: boolean) {
      if (completed) {
        awaitingTranscript = false;
        transcriptionDeadline = null;
      }
      if (text.trim()) activity();
      else arm();
    },
    dispose() {
      active = false;
      cancel?.();
      cancel = undefined;
    },
  };
}
