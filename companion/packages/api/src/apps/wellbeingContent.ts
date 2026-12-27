export const MAX_WELLBEING_ENTRIES = 16;
export const MAX_WELLBEING_STEPS = 8;

export const ACTIVATION_CATEGORIES = ['thinking', 'perception', 'creative', 'everyday'] as const;
export type ActivationCategory = (typeof ACTIVATION_CATEGORIES)[number];

export const MOVEMENT_INTENSITIES = ['very_gentle', 'gentle'] as const;
export type MovementIntensity = (typeof MOVEMENT_INTENSITIES)[number];

export const BIOGRAPHY_THEMES = ['childhood', 'family', 'work', 'places', 'music', 'traditions', 'other'] as const;
export type BiographyTheme = (typeof BIOGRAPHY_THEMES)[number];

export interface ActivationEntry {
  id: string;
  title: string;
  prompt: string;
  instructions: string[];
  durationMinutes: number;
  category: ActivationCategory;
}

export interface MovementEntry {
  id: string;
  title: string;
  prompt: string;
  instructions: string[];
  durationMinutes: number;
  intensity: MovementIntensity;
  seated: boolean;
  safetyNote: string;
}

export interface BiographyEntry {
  id: string;
  title: string;
  prompt: string;
  followUpPrompts: string[];
  durationMinutes: number;
  theme: BiographyTheme;
}

export const DEFAULT_ACTIVATION_ENTRIES: readonly ActivationEntry[] = [
  {
    id: 'a1100000-0000-4000-8000-000000000001',
    title: 'Farben entdecken',
    prompt: 'Welche drei Farben fallen Ihnen gerade in Ihrer Umgebung auf?',
    instructions: [
      'Schauen Sie sich in Ruhe im Raum um.',
      'Nennen Sie drei Farben und einen Gegenstand in jeder Farbe.',
      'Wählen Sie Ihre Lieblingsfarbe und erzählen Sie, woran sie Sie erinnert.',
    ],
    durationMinutes: 5,
    category: 'perception',
  },
  {
    id: 'a1100000-0000-4000-8000-000000000002',
    title: 'Wörterkette',
    prompt: 'Finden Sie gemeinsam Wörter, bei denen das nächste Wort mit dem letzten Buchstaben beginnt.',
    instructions: [
      'Starten Sie mit dem Wort „Sonne“.',
      'Suchen Sie ein Wort mit E und setzen Sie die Kette fort.',
      'Wie viele Wörter schaffen Sie ganz ohne Eile?',
    ],
    durationMinutes: 6,
    category: 'thinking',
  },
  {
    id: 'a1100000-0000-4000-8000-000000000003',
    title: 'Ein kleiner Tagesplan',
    prompt: 'Welche drei angenehmen Dinge möchten Sie heute noch tun?',
    instructions: [
      'Sammeln Sie drei kleine, realistische Ideen.',
      'Bringen Sie die Ideen in eine passende Reihenfolge.',
      'Wählen Sie aus, womit Sie beginnen möchten.',
    ],
    durationMinutes: 5,
    category: 'everyday',
  },
];

export const DEFAULT_MOVEMENT_ENTRIES: readonly MovementEntry[] = [
  {
    id: 'b2200000-0000-4000-8000-000000000001',
    title: 'Schultern lockern',
    prompt: 'Eine kurze, ruhige Bewegungseinheit im Sitzen.',
    instructions: [
      'Setzen Sie sich stabil hin und stellen Sie beide Füße auf den Boden.',
      'Ziehen Sie beide Schultern langsam zu den Ohren und lassen Sie wieder locker.',
      'Kreisen Sie die Schultern behutsam nach hinten.',
      'Atmen Sie zum Abschluss zweimal ruhig ein und aus.',
    ],
    durationMinutes: 4,
    intensity: 'very_gentle',
    seated: true,
    safetyNote: 'Bewegen Sie sich nur so weit, wie es angenehm ist.',
  },
  {
    id: 'b2200000-0000-4000-8000-000000000002',
    title: 'Beine im Sitzen aktivieren',
    prompt: 'Sanfte Bewegungen für Füße und Beine.',
    instructions: [
      'Sitzen Sie aufrecht und halten Sie sich bei Bedarf an der Sitzfläche fest.',
      'Heben Sie abwechselnd eine Ferse und dann die andere an.',
      'Strecken Sie ein Bein bequem nach vorn und stellen Sie es wieder ab.',
      'Wechseln Sie die Seite und machen Sie anschließend eine Pause.',
    ],
    durationMinutes: 5,
    intensity: 'gentle',
    seated: true,
    safetyNote: 'Bei Schmerzen, Atemnot oder Schwindel sofort aufhören.',
  },
  {
    id: 'b2200000-0000-4000-8000-000000000003',
    title: 'Hände und Finger bewegen',
    prompt: 'Eine kleine Bewegungsrunde für Hände und Finger.',
    instructions: [
      'Öffnen und schließen Sie beide Hände langsam fünfmal.',
      'Berühren Sie mit dem Daumen nacheinander jede Fingerspitze.',
      'Kreisen Sie beide Handgelenke vorsichtig.',
      'Schütteln Sie die Hände zum Abschluss ganz locker aus.',
    ],
    durationMinutes: 4,
    intensity: 'very_gentle',
    seated: true,
    safetyNote: 'Lassen Sie schmerzhafte Bewegungen aus.',
  },
];

export const DEFAULT_BIOGRAPHY_ENTRIES: readonly BiographyEntry[] = [
  {
    id: 'c3300000-0000-4000-8000-000000000001',
    title: 'Kindheit und Zuhause',
    prompt: 'Wie sah der Ort aus, an dem Sie als Kind gelebt haben?',
    followUpPrompts: [
      'Welcher Platz dort war Ihnen besonders wichtig?',
      'Wer gehörte damals zu Ihrem Alltag?',
      'Welche Geräusche oder Gerüche verbinden Sie mit diesem Ort?',
    ],
    durationMinutes: 10,
    theme: 'childhood',
  },
  {
    id: 'c3300000-0000-4000-8000-000000000002',
    title: 'Feste und Traditionen',
    prompt: 'An welches Fest oder welche Familientradition erinnern Sie sich gern?',
    followUpPrompts: [
      'Wer war dabei?',
      'Was wurde gegessen, gesungen oder vorbereitet?',
      'Welche Tradition würden Sie gern weitergeben?',
    ],
    durationMinutes: 10,
    theme: 'traditions',
  },
  {
    id: 'c3300000-0000-4000-8000-000000000003',
    title: 'Musik im Leben',
    prompt: 'Welche Musik hat Sie in Ihrem Leben besonders begleitet?',
    followUpPrompts: [
      'Bei welcher Gelegenheit haben Sie diese Musik gehört?',
      'Mit wem verbinden Sie das Lied oder die Musikrichtung?',
      'Gibt es eine Zeile oder Melodie, die Ihnen sofort einfällt?',
    ],
    durationMinutes: 10,
    theme: 'music',
  },
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maximum ? normalized : null;
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    const normalized = text(candidate, 240);
    return normalized ? [normalized] : [];
  }).slice(0, MAX_WELLBEING_STEPS);
}

function duration(value: unknown, maximum: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maximum ? value : null;
}

function cloneActivationDefaults(): ActivationEntry[] {
  return DEFAULT_ACTIVATION_ENTRIES.map((entry) => ({ ...entry, instructions: [...entry.instructions] }));
}

function cloneMovementDefaults(): MovementEntry[] {
  return DEFAULT_MOVEMENT_ENTRIES.map((entry) => ({ ...entry, instructions: [...entry.instructions] }));
}

function cloneBiographyDefaults(): BiographyEntry[] {
  return DEFAULT_BIOGRAPHY_ENTRIES.map((entry) => ({ ...entry, followUpPrompts: [...entry.followUpPrompts] }));
}

export function configuredActivationEntries(value: unknown): ActivationEntry[] {
  const entries: ActivationEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const candidate of value.slice(0, MAX_WELLBEING_ENTRIES)) {
      if (!candidate || typeof candidate !== 'object') continue;
      const record = candidate as Record<string, unknown>;
      const id = text(record.id, 36)?.toLowerCase();
      const title = text(record.title, 120);
      const prompt = text(record.prompt, 320);
      const instructions = textList(record.instructions);
      const durationMinutes = duration(record.durationMinutes, 60);
      const category = ACTIVATION_CATEGORIES.includes(record.category as ActivationCategory)
        ? (record.category as ActivationCategory)
        : null;
      if (!id || !UUID_PATTERN.test(id) || seen.has(id) || !title || !prompt || !instructions.length || !durationMinutes || !category) continue;
      seen.add(id);
      entries.push({ id, title, prompt, instructions, durationMinutes, category });
    }
  }
  return entries.length ? entries : cloneActivationDefaults();
}

export function configuredMovementEntries(value: unknown): MovementEntry[] {
  const entries: MovementEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const candidate of value.slice(0, MAX_WELLBEING_ENTRIES)) {
      if (!candidate || typeof candidate !== 'object') continue;
      const record = candidate as Record<string, unknown>;
      const id = text(record.id, 36)?.toLowerCase();
      const title = text(record.title, 120);
      const prompt = text(record.prompt, 320);
      const instructions = textList(record.instructions);
      const durationMinutes = duration(record.durationMinutes, 30);
      const safetyNote = text(record.safetyNote, 240);
      const intensity = MOVEMENT_INTENSITIES.includes(record.intensity as MovementIntensity)
        ? (record.intensity as MovementIntensity)
        : null;
      if (!id || !UUID_PATTERN.test(id) || seen.has(id) || !title || !prompt || !instructions.length || !durationMinutes || !safetyNote || !intensity) continue;
      seen.add(id);
      entries.push({ id, title, prompt, instructions, durationMinutes, intensity, seated: record.seated === true, safetyNote });
    }
  }
  return entries.length ? entries : cloneMovementDefaults();
}

export function configuredBiographyEntries(value: unknown): BiographyEntry[] {
  const entries: BiographyEntry[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const candidate of value.slice(0, MAX_WELLBEING_ENTRIES)) {
      if (!candidate || typeof candidate !== 'object') continue;
      const record = candidate as Record<string, unknown>;
      const id = text(record.id, 36)?.toLowerCase();
      const title = text(record.title, 120);
      const prompt = text(record.prompt, 320);
      const followUpPrompts = textList(record.followUpPrompts);
      const durationMinutes = duration(record.durationMinutes, 60);
      const theme = BIOGRAPHY_THEMES.includes(record.theme as BiographyTheme)
        ? (record.theme as BiographyTheme)
        : null;
      if (!id || !UUID_PATTERN.test(id) || seen.has(id) || !title || !prompt || !followUpPrompts.length || !durationMinutes || !theme) continue;
      seen.add(id);
      entries.push({ id, title, prompt, followUpPrompts, durationMinutes, theme });
    }
  }
  return entries.length ? entries : cloneBiographyDefaults();
}
