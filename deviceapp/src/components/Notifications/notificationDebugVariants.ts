import type { GlobalInfo } from "../Wrapper/GlobalProvider";

export type NotificationDebugVariantId =
  | "empty"
  | "idle"
  | "info"
  | "analyzing"
  | "reminder"
  | "success"
  | "error"
  | "warning"
  | "scene"
  | "question"
  | "question-ready"
  | "question-waiting"
  | "question-talking"
  | "question-listening"
  | "question-done"
  | "listening"
  | "not-listening"
  | "active-intake";

export type NotificationDebugVariant = {
  id: NotificationDebugVariantId;
  label: string;
  globalInfo: GlobalInfo;
  activeIntakeTime?: boolean;
};

export const NOTIFICATION_DEBUG_VARIANTS: NotificationDebugVariant[] = [
  {
    id: "empty",
    label: "Leer",
    globalInfo: {
      status: "empty",
      title: "",
    },
  },
  {
    id: "idle",
    label: "Idle",
    globalInfo: {
      status: "idle",
      title: "Bereit",
    },
  },
  {
    id: "info",
    label: "Info",
    globalInfo: {
      status: "info",
      title: "Kamera ist bereit",
    },
  },
  {
    id: "analyzing",
    label: "Analyse",
    globalInfo: {
      status: "analyzing",
      title: "Medikament wird analysiert",
    },
  },
  {
    id: "reminder",
    label: "Erinnerung",
    globalInfo: {
      status: "reminder",
      title: "Medikamente vergessen?",
    },
  },
  {
    id: "success",
    label: "Erfolg",
    globalInfo: {
      status: "success",
      title: "Medikamenteneinnahme erfolgreich",
    },
  },
  {
    id: "error",
    label: "Fehler",
    globalInfo: {
      status: "error",
      title: "Medikament konnte nicht erkannt werden",
      details: "Bitte halte die Packung erneut vor die Kamera.",
    },
  },
  {
    id: "warning",
    label: "Warnung",
    globalInfo: {
      status: "warning",
      title: "Falsches Medikament erkannt",
      sound: "alarmclock.mp3",
      actionLabel: "Trotzdem fortfahren",
    },
  },
  {
    id: "scene",
    label: "Szene",
    globalInfo: {
      status: "scene",
      title: "Die Szene hat sich veraendert",
    },
  },
  {
    id: "question",
    label: "Frage",
    globalInfo: {
      status: "question",
      title: "Ist dies das richtige Medikament?",
      chatStatus: "waiting",
      reasonText:
        "Die Packung passt zum Medikamentenplan, aber die Beleuchtung ist uneindeutig.",
      reasonProbability: 72,
    },
  },
  {
    id: "question-waiting",
    label: "Chat wartet",
    globalInfo: {
      status: "question",
      title: "Rückfragen zu deiner Medikamenteneinnahme",
      chatStatus: "waiting",
    },
  },
  {
    id: "question-ready",
    label: "Chat bereit",
    globalInfo: {
      status: "question",
      title: "Rückfragen zu deiner Medikamenteneinnahme",
      chatStatus: "ready",
    },
  },
  {
    id: "question-talking",
    label: "Chat spricht",
    globalInfo: {
      status: "question",
      title: "Rückfragen zu deiner Medikamenteneinnahme",
      chatStatus: "talking",
    },
  },
  {
    id: "question-listening",
    label: "Chat hört zu",
    globalInfo: {
      status: "question",
      title: "Rückfragen zu deiner Medikamenteneinnahme",
      chatStatus: "listening",
    },
  },
  {
    id: "question-done",
    label: "Chat fertig",
    globalInfo: {
      status: "question",
      title: "Rückfragen zu deiner Medikamenteneinnahme",
      chatStatus: "done",
    },
  },
  {
    id: "listening",
    label: "Listening",
    globalInfo: {
      status: "listening",
      title: "Ich hoere zu",
    },
  },
  {
    id: "not-listening",
    label: "Not listening",
    globalInfo: {
      status: "not-listening",
      title: "Mikrofon pausiert",
    },
  },
  {
    id: "active-intake",
    label: "Aktive Einnahme",
    activeIntakeTime: true,
    globalInfo: {
      status: "reminder",
      title: "Einnahme ist jetzt faellig",
    },
  },
];

export function getNotificationDebugVariant(
  value: unknown,
): NotificationDebugVariant {
  const matchingVariant = NOTIFICATION_DEBUG_VARIANTS.find(
    (variant) => variant.id === value,
  );

  return matchingVariant ?? NOTIFICATION_DEBUG_VARIANTS[1];
}
