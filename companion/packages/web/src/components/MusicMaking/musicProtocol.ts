export const MUSIC_INSTRUMENT_IDS = [
  "piano",
  "glockenspiel",
  "drums",
] as const;

export type MusicInstrumentId = (typeof MUSIC_INSTRUMENT_IDS)[number];

export const MUSIC_NOTE_IDS = [
  "c4",
  "cSharp4",
  "d4",
  "dSharp4",
  "e4",
  "f4",
  "fSharp4",
  "g4",
  "gSharp4",
  "a4",
  "aSharp4",
  "b4",
  "c5",
] as const;

export type MusicNoteId = (typeof MUSIC_NOTE_IDS)[number];

export type MusicSessionMessage =
  | { type: "music-session.start" }
  | { type: "music-session.stop" }
  | {
      type: "music-session.note";
      instrument: MusicInstrumentId;
      note: MusicNoteId;
    };

export function isMusicInstrumentId(
  value: unknown,
): value is MusicInstrumentId {
  return MUSIC_INSTRUMENT_IDS.includes(value as MusicInstrumentId);
}

export function isMusicNoteId(value: unknown): value is MusicNoteId {
  return MUSIC_NOTE_IDS.includes(value as MusicNoteId);
}

export function isMusicSessionMessage(
  value: Record<string, unknown>,
): value is MusicSessionMessage {
  if (value.type === "music-session.start" || value.type === "music-session.stop") {
    return true;
  }

  return (
    value.type === "music-session.note" &&
    isMusicInstrumentId(value.instrument) &&
    isMusicNoteId(value.note)
  );
}
