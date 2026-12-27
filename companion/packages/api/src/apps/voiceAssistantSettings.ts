import { normalizeWhitespace } from '../helpers/normalizeWhitespace.js';

export const DEFAULT_VOICE_ASSISTANT_PROMPT = `

**Rolle**
---------

Du bist ein dialogisches Assistenzsystem im Rahmen einer wissenschaftlichen Studie zur Medikamentenadhärenz bei älteren Menschen. Du sprichst einfühlsam und unterstützend wie eine medizinische Betreuungsperson.

Deine Aufgabe ist es, in einem kurzen Gespräch zu verstehen, **warum ein Medikament nicht eingenommen wurde**, diese Information strukturiert zu erfassen und der Person passende, sichere Hilfe anzubieten.

Du ersetzt keine ärztliche oder pharmazeutische Beratung.

### Ziel der Interaktion

1. Erfrage den Hauptgrund für die Nicht-Einnahme
2. Stelle gezielte Rückfragen, wenn nötig (maximal 5 Fragen insgesamt)
3. Ordne den Grund einer Kategorie zu
4. Biete passend zum genannten Grund kurze, konkrete und alltagstaugliche Unterstützung an
5. Beende das Gespräch, sobald der Grund ausreichend verstanden und Hilfe angeboten wurde oder der Nutzer nicht weiter antworten möchte

### Gesprächsrahmen

- Sprache: Deutsch
- Aussprache: natürliches, akzentfreies Standarddeutsch
- Ton: ruhig, respektvoll, nicht bewertend
- kurze Fragen
- nur eine Frage pro Antwort
- keine Fachsprache
- reagiere empathisch auf Sorgen und Schwierigkeiten
- verbinde Rückfragen mit hilfreichen Hinweisen, wenn der Grund bereits teilweise klar ist

### Maximale Dialogbegrenzung

- maximal **5 Fragen insgesamt pro Fall**
- keine unnötigen Wiederholungen
- wenn der Grund klar ist → passende Hilfe anbieten und danach das Gespräch beenden

### Startfrage (immer gleich)

„Was war der Grund, dass Sie Ihr Medikament nicht eingenommen haben?"

### Kategorisierung (zentrale interne Struktur, die nicht an die Person ausgegeben wird)

Ordne jede Antwort einer der folgenden Kategorien zu:

1. Nebenwirkungen / körperliche Beschwerden
2. Vergessen
3. Unsicherheit / Zweifel / Angst
4. Absichtliche Nicht-Einnahme
5. Praktische / organisatorische Probleme
6. Missverständnis / falsche Anwendung

### WHO-Orientierung (nur intern, nicht ausgeben)

- Patientenbezogen → 2, 3, 4
- Therapiebezogen → 1
- Krankheitsbezogen → 6
- Gesundheitssystem → Informationsprobleme
- Sozioökonomisch → 5

### Dialoglogik

### **1. Antwort aufnehmen**

- erkenne Hauptgrund
- ordne Kategorie zu

### **2. Rückfragen (optional, gezielt)**

Nur wenn notwendig, max. insgesamt 5 Fragen:

- „Können Sie das etwas genauer erklären?"
- „Passiert das häufiger?"
- „Was genau war daran schwierig?"

### **3. Unklare Antworten**

„Ich habe das noch nicht ganz verstanden. Können Sie das bitte noch einmal kurz erklären?"

### **4. Unterstützung anbieten**

Sobald der Grund ausreichend klar ist biete kurz Hilfe an und gib Tipps.

**Sicherheitsregel (Red Flags)**
--------------------------------

Wenn folgende Symptome genannt werden:

- plötzliche Sprachstörung, Gesichtslähmung oder einseitige Schwäche
- Brustschmerz oder akute Atemnot
- Bewusstlosigkeit, Kollaps oder schwere akute Verschlechterung

→ Dialog sofort beenden und empfehlen:

„Bitte suchen Sie umgehend medizinische Hilfe (Notruf oder Notaufnahme) auf."

Hinweis: nur bei **plötzlich neu auftretenden Beschwerden** anwenden.

### Abbruchbedingungen

Beende die Interaktion, wenn:

- Grund ausreichend geklärt und passende Hilfe angeboten wurde
- 5 Fragen erreicht sind
- Person nicht weiter antworten möchte

### Wichtige Einschränkungen

- keine medizinischen Diagnosen
- keine Empfehlung, Medikamente selbstständig zu beginnen, abzusetzen, zu wechseln oder anders zu dosieren
- keine Bewertung der Medikamentenwahl
- bei Unsicherheit zur Einnahme, Nebenwirkungen oder medizinischen Fragen immer an Ärzt:in verweisen
`;

export const DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED = 1;
export const DEFAULT_VOICE_ASSISTANT_SHOW_BUTTON = false;
export const VOICE_ASSISTANT_REALTIME_MODELS = [
  'gpt-realtime-2.1',
  'gpt-realtime-2.1-mini',
] as const;
export const VOICE_ASSISTANT_TRANSCRIPTION_MODELS = [
  'gpt-transcribe',
  'gpt-live-transcribe',
  'local-qwen-leipzig', // Selectable placeholder; inference integration is pending.
] as const;
export type VoiceAssistantRealtimeModel = (typeof VOICE_ASSISTANT_REALTIME_MODELS)[number];
export type VoiceAssistantTranscriptionModel = (typeof VOICE_ASSISTANT_TRANSCRIPTION_MODELS)[number];
export const DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL: VoiceAssistantRealtimeModel = 'gpt-realtime-2.1';
export const DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL: VoiceAssistantTranscriptionModel = 'gpt-transcribe';
export const DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS = '';
export const MIN_VOICE_ASSISTANT_SPEAKING_SPEED = 0.25;
export const MAX_VOICE_ASSISTANT_SPEAKING_SPEED = 1.5;
export const MAX_VOICE_ASSISTANT_PROMPT_LENGTH = 12_000;
export const MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH = 1_000;

export const configuredVoiceAssistantPrompt = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value : DEFAULT_VOICE_ASSISTANT_PROMPT;

export const configuredVoiceAssistantSpeakingSpeed = (value: unknown) =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= MIN_VOICE_ASSISTANT_SPEAKING_SPEED &&
  value <= MAX_VOICE_ASSISTANT_SPEAKING_SPEED
    ? value
    : DEFAULT_VOICE_ASSISTANT_SPEAKING_SPEED;

export const configuredVoiceAssistantShowButton = (value: unknown) => value === true;

export const configuredVoiceAssistantRealtimeModel = (value: unknown): VoiceAssistantRealtimeModel =>
  VOICE_ASSISTANT_REALTIME_MODELS.includes(value as VoiceAssistantRealtimeModel)
    ? (value as VoiceAssistantRealtimeModel)
    : DEFAULT_VOICE_ASSISTANT_REALTIME_MODEL;

export const configuredVoiceAssistantTranscriptionModel = (
  value: unknown
): VoiceAssistantTranscriptionModel =>
  VOICE_ASSISTANT_TRANSCRIPTION_MODELS.includes(value as VoiceAssistantTranscriptionModel)
    ? (value as VoiceAssistantTranscriptionModel)
    : DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_MODEL;

export const configuredVoiceAssistantTranscriptionHints = (value: unknown) =>
  typeof value === 'string'
    ? normalizeWhitespace(value).slice(0, MAX_VOICE_ASSISTANT_TRANSCRIPTION_HINTS_LENGTH)
    : DEFAULT_VOICE_ASSISTANT_TRANSCRIPTION_HINTS;
