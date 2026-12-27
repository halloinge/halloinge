export type DeepAiDetectMode = "intake" | "fall" | "whatDoYouSee";

export type ScenarioId =
  | "scenario1"
  | "scenario2"
  | "scenario3"
  | "scenario4"
  | "scenario5"
  | "scenario6"
  | "scenario7";

export const SCENARIO_TEXT: Record<
  ScenarioId,
  { title: string; description: string }
> = {
  scenario1: {
    title: "Szenario 1: Reguläre Medikamenteneinnahme",
    description:
      "Die Erinnerung wird ausgelöst und die Einnahme soll vollständig durchgeführt werden.",
  },
  scenario2: {
    title: "Szenario 2: Entnahme ohne Einnahme",
    description:
      "Das Medikament wird entnommen, aber nicht eingenommen. Das System gibt eine klare Rückmeldung.",
  },
  scenario3: {
    title: "Szenario 3: Rückfrage-Chat",
    description:
      "Die Rückfrage zur Medikamenteneinnahme wird angezeigt. Der Sprachdialog startet nach Auswahl von „Beantworten“.",
  },
  scenario4: {
    title: "Szenario 4: Vergessene Einnahme mit erneuter Erinnerung",
    description:
      "Die erste Erinnerung bleibt unbeantwortet, danach folgt automatisch eine zweite Erinnerung.",
  },
  scenario5: {
    title: "Szenario 5: Übersicht über Medikation",
    description:
      "Die geplanten Einnahmen für heute werden als gut lesbare Übersicht eingeblendet.",
  },
  scenario6: {
    title: "Szenario 6: Warnhinweis zur Einnahme",
    description:
      "Es wird ein großer roter Warnhinweis eingeblendet und der Hinweiston abgespielt.",
  },
  scenario7: {
    title: "Szenario 7: Sturzerkennung",
    description:
      "Die Kameraaufnahme wird gestartet und die Sequenz gezielt auf einen möglichen Sturz analysiert.",
  },
};

export const KEYPOINT_NAMES = [
  "nose",
  "left_eye",
  "right_eye",
  "left_ear",
  "right_ear",
  "left_shoulder",
  "right_shoulder",
  "left_elbow",
  "right_elbow",
  "left_wrist",
  "right_wrist",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
  ...Array.from({ length: 21 }, (_, i) => `left_hand_${i}`),
  ...Array.from({ length: 21 }, (_, i) => `right_hand_${i}`),
];

export const BODY_SKELETON: Array<[number, number]> = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4],
  [0, 5],
  [0, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 6],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];

const RIGHT_ARM = [6, 8, 10];
const LEFT_ARM = [5, 7, 9];
const SPINE = [5, 6, 11, 12];
const LEFT_LEG = [11, 13, 15];
const RIGHT_LEG = [12, 14, 16];
const FACE = [0, 1, 2, 3, 4];

export const CONF_THRESH = 0.3;
export const LINE_CONF_THRESH = 0.5;

export function getSegmentColor(a: number, b: number): string {
  if (RIGHT_ARM.includes(a) && RIGHT_ARM.includes(b)) return "tomato";
  if (LEFT_ARM.includes(a) && LEFT_ARM.includes(b)) return "mediumseagreen";
  if (SPINE.includes(a) && SPINE.includes(b)) return "dodgerblue";
  if (LEFT_LEG.includes(a) && LEFT_LEG.includes(b)) return "blueviolet";
  if (RIGHT_LEG.includes(a) && RIGHT_LEG.includes(b)) return "gold";
  if (FACE.includes(a) && FACE.includes(b)) return "hotpink";
  return "white";
}

export function formatNextIntakeDateTime(timestamp: number | null) {
  if (!timestamp) {
    return "Derzeit keine naechste Einnahme geladen";
  }

  return new Date(timestamp).toLocaleString("de-DE", {
    weekday: "long",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
