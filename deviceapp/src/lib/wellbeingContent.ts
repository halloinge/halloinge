import type {
  DeviceActivationEntry,
  DeviceBiographyEntry,
  DeviceMovementEntry,
} from "./devicePairing";

export const MAX_DEVICE_WELLBEING_ENTRIES = 16;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIVATION_CATEGORIES = new Set([
  "thinking",
  "perception",
  "creative",
  "everyday",
]);
const MOVEMENT_INTENSITIES = new Set(["very_gentle", "gentle"]);
const BIOGRAPHY_THEMES = new Set([
  "childhood",
  "family",
  "work",
  "places",
  "music",
  "traditions",
  "other",
]);

export const DEFAULT_DEVICE_ACTIVATION_ENTRIES: readonly DeviceActivationEntry[] = [
  {
    id: "a1100000-0000-4000-8000-000000000001",
    title: "Farben entdecken",
    prompt: "Welche drei Farben fallen dir gerade in deiner Umgebung auf?",
    instructions: [
      "Schau dich in Ruhe im Raum um.",
      "Nenne drei Farben und einen Gegenstand in jeder Farbe.",
      "Wähle deine Lieblingsfarbe und erzähle, woran sie dich erinnert.",
    ],
    durationMinutes: 5,
    category: "perception",
  },
  {
    id: "a1100000-0000-4000-8000-000000000002",
    title: "Wörterkette",
    prompt:
      "Finde Wörter, bei denen das nächste Wort mit dem letzten Buchstaben beginnt.",
    instructions: [
      "Starte mit dem Wort „Sonne“.",
      "Suche ein Wort mit E und setze die Kette fort.",
      "Wie viele Wörter schaffst du ganz ohne Eile?",
    ],
    durationMinutes: 6,
    category: "thinking",
  },
  {
    id: "a1100000-0000-4000-8000-000000000003",
    title: "Ein kleiner Tagesplan",
    prompt: "Welche drei angenehmen Dinge möchtest du heute noch tun?",
    instructions: [
      "Sammle drei kleine, realistische Ideen.",
      "Bringe die Ideen in eine passende Reihenfolge.",
      "Wähle aus, womit du beginnen möchtest.",
    ],
    durationMinutes: 5,
    category: "everyday",
  },
];

export const DEFAULT_DEVICE_MOVEMENT_ENTRIES: readonly DeviceMovementEntry[] = [
  {
    id: "b2200000-0000-4000-8000-000000000001",
    title: "Schultern lockern",
    prompt: "Eine kurze, ruhige Bewegungseinheit im Sitzen.",
    instructions: [
      "Setz dich stabil hin und stelle beide Füße auf den Boden.",
      "Zieh beide Schultern langsam zu den Ohren und lass wieder locker.",
      "Kreise die Schultern behutsam nach hinten.",
      "Atme zum Abschluss zweimal ruhig ein und aus.",
    ],
    durationMinutes: 4,
    intensity: "very_gentle",
    seated: true,
    safetyNote: "Bewege dich nur so weit, wie es angenehm ist.",
  },
  {
    id: "b2200000-0000-4000-8000-000000000002",
    title: "Beine im Sitzen aktivieren",
    prompt: "Sanfte Bewegungen für Füße und Beine.",
    instructions: [
      "Sitz aufrecht und halte dich bei Bedarf an der Sitzfläche fest.",
      "Hebe abwechselnd eine Ferse und dann die andere an.",
      "Strecke ein Bein bequem nach vorn und stelle es wieder ab.",
      "Wechsle die Seite und mach anschließend eine Pause.",
    ],
    durationMinutes: 5,
    intensity: "gentle",
    seated: true,
    safetyNote: "Bei Schmerzen, Atemnot oder Schwindel sofort aufhören.",
  },
  {
    id: "b2200000-0000-4000-8000-000000000003",
    title: "Hände und Finger bewegen",
    prompt: "Eine kleine Bewegungsrunde für Hände und Finger.",
    instructions: [
      "Öffne und schließe beide Hände langsam fünfmal.",
      "Berühre mit dem Daumen nacheinander jede Fingerspitze.",
      "Kreise beide Handgelenke vorsichtig.",
      "Schüttle die Hände zum Abschluss ganz locker aus.",
    ],
    durationMinutes: 4,
    intensity: "very_gentle",
    seated: true,
    safetyNote: "Lass schmerzhafte Bewegungen aus.",
  },
];

export const DEFAULT_DEVICE_BIOGRAPHY_ENTRIES: readonly DeviceBiographyEntry[] = [
  {
    id: "c3300000-0000-4000-8000-000000000001",
    title: "Kindheit und Zuhause",
    prompt: "Wie sah der Ort aus, an dem du als Kind gelebt hast?",
    followUpPrompts: [
      "Welcher Platz dort war dir besonders wichtig?",
      "Wer gehörte damals zu deinem Alltag?",
      "Welche Geräusche oder Gerüche verbindest du mit diesem Ort?",
    ],
    durationMinutes: 10,
    theme: "childhood",
  },
  {
    id: "c3300000-0000-4000-8000-000000000002",
    title: "Feste und Traditionen",
    prompt:
      "An welches Fest oder welche Familientradition erinnerst du dich gern?",
    followUpPrompts: [
      "Wer war dabei?",
      "Was wurde gegessen, gesungen oder vorbereitet?",
      "Welche Tradition würdest du gern weitergeben?",
    ],
    durationMinutes: 10,
    theme: "traditions",
  },
  {
    id: "c3300000-0000-4000-8000-000000000003",
    title: "Musik im Leben",
    prompt: "Welche Musik hat dich in deinem Leben besonders begleitet?",
    followUpPrompts: [
      "Bei welcher Gelegenheit hast du diese Musik gehört?",
      "Mit wem verbindest du das Lied oder die Musikrichtung?",
      "Gibt es eine Zeile oder Melodie, die dir sofort einfällt?",
    ],
    durationMinutes: 10,
    theme: "music",
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function text(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maximum ? normalized : null;
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .flatMap((candidate) => {
      const normalized = text(candidate, 240);
      return normalized ? [normalized] : [];
    })
    .slice(0, 8);
}

function duration(value: unknown, maximum: number): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= maximum
    ? value
    : null;
}

function activationDefaults(): DeviceActivationEntry[] {
  return DEFAULT_DEVICE_ACTIVATION_ENTRIES.map((entry) => ({
    ...entry,
    instructions: [...entry.instructions],
  }));
}

function movementDefaults(): DeviceMovementEntry[] {
  return DEFAULT_DEVICE_MOVEMENT_ENTRIES.map((entry) => ({
    ...entry,
    instructions: [...entry.instructions],
  }));
}

function biographyDefaults(): DeviceBiographyEntry[] {
  return DEFAULT_DEVICE_BIOGRAPHY_ENTRIES.map((entry) => ({
    ...entry,
    followUpPrompts: [...entry.followUpPrompts],
  }));
}

export function activationEntriesFromSnapshot(
  value: unknown,
): DeviceActivationEntry[] {
  const entries: DeviceActivationEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const candidate of value.slice(0, MAX_DEVICE_WELLBEING_ENTRIES)) {
      if (!isRecord(candidate)) continue;
      const id = text(candidate.id, 36)?.toLowerCase();
      const title = text(candidate.title, 120);
      const prompt = text(candidate.prompt, 320);
      const instructions = textList(candidate.instructions);
      const durationMinutes = duration(candidate.durationMinutes, 60);
      const category = text(candidate.category, 20);
      if (
        !id ||
        !UUID_PATTERN.test(id) ||
        seen.has(id) ||
        !title ||
        !prompt ||
        !instructions.length ||
        !durationMinutes ||
        !category ||
        !ACTIVATION_CATEGORIES.has(category)
      ) {
        continue;
      }
      seen.add(id);
      entries.push({
        id,
        title,
        prompt,
        instructions,
        durationMinutes,
        category: category as DeviceActivationEntry["category"],
      });
    }
  }
  return entries.length ? entries : activationDefaults();
}

export function movementEntriesFromSnapshot(
  value: unknown,
): DeviceMovementEntry[] {
  const entries: DeviceMovementEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const candidate of value.slice(0, MAX_DEVICE_WELLBEING_ENTRIES)) {
      if (!isRecord(candidate)) continue;
      const id = text(candidate.id, 36)?.toLowerCase();
      const title = text(candidate.title, 120);
      const prompt = text(candidate.prompt, 320);
      const instructions = textList(candidate.instructions);
      const durationMinutes = duration(candidate.durationMinutes, 30);
      const intensity = text(candidate.intensity, 20);
      const safetyNote = text(candidate.safetyNote, 240);
      if (
        !id ||
        !UUID_PATTERN.test(id) ||
        seen.has(id) ||
        !title ||
        !prompt ||
        !instructions.length ||
        !durationMinutes ||
        !intensity ||
        !MOVEMENT_INTENSITIES.has(intensity) ||
        !safetyNote
      ) {
        continue;
      }
      seen.add(id);
      entries.push({
        id,
        title,
        prompt,
        instructions,
        durationMinutes,
        intensity: intensity as DeviceMovementEntry["intensity"],
        seated: candidate.seated === true,
        safetyNote,
      });
    }
  }
  return entries.length ? entries : movementDefaults();
}

export function biographyEntriesFromSnapshot(
  value: unknown,
): DeviceBiographyEntry[] {
  const entries: DeviceBiographyEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const candidate of value.slice(0, MAX_DEVICE_WELLBEING_ENTRIES)) {
      if (!isRecord(candidate)) continue;
      const id = text(candidate.id, 36)?.toLowerCase();
      const title = text(candidate.title, 120);
      const prompt = text(candidate.prompt, 320);
      const followUpPrompts = textList(candidate.followUpPrompts);
      const durationMinutes = duration(candidate.durationMinutes, 60);
      const theme = text(candidate.theme, 20);
      if (
        !id ||
        !UUID_PATTERN.test(id) ||
        seen.has(id) ||
        !title ||
        !prompt ||
        !followUpPrompts.length ||
        !durationMinutes ||
        !theme ||
        !BIOGRAPHY_THEMES.has(theme)
      ) {
        continue;
      }
      seen.add(id);
      entries.push({
        id,
        title,
        prompt,
        followUpPrompts,
        durationMinutes,
        theme: theme as DeviceBiographyEntry["theme"],
      });
    }
  }
  return entries.length ? entries : biographyDefaults();
}

/** Only these shipped suggestions participate in device UI address translation. */
export function isDefaultWellbeingText(entryId: string, text: string): boolean {
  const entry = [...DEFAULT_DEVICE_ACTIVATION_ENTRIES, ...DEFAULT_DEVICE_MOVEMENT_ENTRIES,
    ...DEFAULT_DEVICE_BIOGRAPHY_ENTRIES].find(candidate => candidate.id === entryId);
  if (!entry) return false;
  return Object.values(entry).some(value => value === text || (Array.isArray(value) && value.includes(text)));
}
