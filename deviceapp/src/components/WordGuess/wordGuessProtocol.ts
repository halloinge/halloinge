export const WORD_GUESS_WORDS = [
  { id: "sonne", word: "SONNE", hint: "Sie scheint am Himmel." },
  { id: "garten", word: "GARTEN", hint: "Hier wachsen Blumen und Pflanzen." },
  { id: "musik", word: "MUSIK", hint: "Man kann sie hören und gemeinsam machen." },
  { id: "kaffee", word: "KAFFEE", hint: "Ein beliebtes warmes Getränk." },
  { id: "familie", word: "FAMILIE", hint: "Menschen, die zusammengehören." },
  { id: "urlaub", word: "URLAUB", hint: "Eine schöne Pause vom Alltag." },
  { id: "blume", word: "BLUME", hint: "Sie wächst und kann bunt blühen." },
  { id: "kuchen", word: "KUCHEN", hint: "Etwas Süßes, oft zum Kaffee." },
  { id: "vogel", word: "VOGEL", hint: "Ein Tier mit Federn." },
  { id: "freunde", word: "FREUNDE", hint: "Menschen, mit denen man gern Zeit verbringt." },
  { id: "sommer", word: "SOMMER", hint: "Eine warme Jahreszeit." },
  { id: "katze", word: "KATZE", hint: "Ein Haustier, das schnurren kann." },
] as const;

export const WORD_GUESS_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
export const WORD_GUESS_MAX_MISTAKES = 6;

export type WordGuessWordId = (typeof WORD_GUESS_WORDS)[number]["id"];

export type WordGuessMessage =
  | {
      type: "word-guess.start";
      roundId: string;
      wordId: WordGuessWordId;
    }
  | {
      type: "word-guess.guess";
      roundId: string;
      letter: string;
    }
  | { type: "word-guess.stop" };

const WORD_IDS = new Set<string>(WORD_GUESS_WORDS.map(({ id }) => id));
const LETTERS = new Set(WORD_GUESS_ALPHABET);
const ROUND_ID_PATTERN = /^[a-zA-Z0-9-]{1,80}$/;

export function isWordGuessWordId(value: unknown): value is WordGuessWordId {
  return typeof value === "string" && WORD_IDS.has(value);
}

export function isWordGuessMessage(
  value: Record<string, unknown>,
): value is WordGuessMessage {
  if (value.type === "word-guess.stop") return true;

  if (
    typeof value.roundId !== "string" ||
    !ROUND_ID_PATTERN.test(value.roundId)
  ) {
    return false;
  }

  if (value.type === "word-guess.start") {
    return isWordGuessWordId(value.wordId);
  }

  return (
    value.type === "word-guess.guess" &&
    typeof value.letter === "string" &&
    LETTERS.has(value.letter)
  );
}

export function wordGuessWord(wordId: WordGuessWordId) {
  return (
    WORD_GUESS_WORDS.find((candidate) => candidate.id === wordId) ||
    WORD_GUESS_WORDS[0]
  );
}

export function nextWordGuessWordId(
  wordId: WordGuessWordId,
): WordGuessWordId {
  const index = WORD_GUESS_WORDS.findIndex((candidate) => candidate.id === wordId);
  return WORD_GUESS_WORDS[(index + 1) % WORD_GUESS_WORDS.length].id;
}

export function createWordGuessRoundId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `round-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function incorrectWordGuessLetters(
  word: string,
  guessedLetters: readonly string[],
) {
  return guessedLetters.filter((letter) => !word.includes(letter));
}

export function wordGuessOutcome(
  word: string,
  guessedLetters: readonly string[],
): "playing" | "won" | "lost" {
  if (
    incorrectWordGuessLetters(word, guessedLetters).length >=
    WORD_GUESS_MAX_MISTAKES
  ) {
    return "lost";
  }

  return [...new Set(word)].every((letter) => guessedLetters.includes(letter))
    ? "won"
    : "playing";
}
