import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconCheck, IconRotateClockwise } from "@tabler/icons-react";
import { AppIcon, DeviceShortcuts, AccessibleButton } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "../DeviceControl";
import { useVideoCall } from "../VideoCall";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import {
  createWordGuessRoundId,
  incorrectWordGuessLetters,
  nextWordGuessWordId,
  WORD_GUESS_ALPHABET,
  WORD_GUESS_MAX_MISTAKES,
  type WordGuessMessage,
  type WordGuessWordId,
  wordGuessOutcome,
  wordGuessWord,
} from "./wordGuessProtocol";
import styles from "./wordGuessApp.module.scss";

type RoundState = {
  id: string;
  wordId: WordGuessWordId;
  guessedLetters: string[];
};

function initialRound(message: WordGuessMessage | null): RoundState {
  if (message?.type === "word-guess.start") {
    return {
      id: message.roundId,
      wordId: message.wordId,
      guessedLetters: [],
    };
  }

  return {
    id: createWordGuessRoundId(),
    wordId: "sonne",
    guessedLetters: [],
  };
}

export default function WordGuessApp() {
  const t = useDeviceText();
  const { callState, wordGuessMessage, sendWordGuessMessage } = useVideoCall();
  const selectionNavigation = useSelectionNavigation();
  const shared = callState.phase === "active" && !callState.isMock;
  const remoteRoundAtMountRef = useRef(
    wordGuessMessage?.type === "word-guess.start",
  );
  const [round, setRound] = useState<RoundState>(() =>
    initialRound(wordGuessMessage),
  );
  const roundRef = useRef(round);
  const [selectedLetterIndex, setSelectedLetterIndex] = useState(0);
  const letterRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const entry = useMemo(() => wordGuessWord(round.wordId), [round.wordId]);
  const incorrectLetters = incorrectWordGuessLetters(
    entry.word,
    round.guessedLetters,
  );
  const outcome = wordGuessOutcome(entry.word, round.guessedLetters);
  const remainingMistakes = WORD_GUESS_MAX_MISTAKES - incorrectLetters.length;
  const selectedLetter = WORD_GUESS_ALPHABET[selectedLetterIndex];

  const applyRound = useCallback((roundId: string, wordId: WordGuessWordId) => {
    const nextRound = { id: roundId, wordId, guessedLetters: [] };
    roundRef.current = nextRound;
    setRound(nextRound);
    setSelectedLetterIndex(0);
  }, []);

  const applyGuess = useCallback((roundId: string, letter: string) => {
    const current = roundRef.current;
    if (
      current.id !== roundId ||
      current.guessedLetters.includes(letter) ||
      wordGuessOutcome(
        wordGuessWord(current.wordId).word,
        current.guessedLetters,
      ) !== "playing"
    ) {
      return;
    }

    const nextRound = {
      ...current,
      guessedLetters: [...current.guessedLetters, letter],
    };
    roundRef.current = nextRound;
    setRound(nextRound);
    setSelectedLetterIndex(index => {
      const available = (candidate: string) => !nextRound.guessedLetters.includes(candidate);
      if (available(WORD_GUESS_ALPHABET[index])) return index;
      const next = WORD_GUESS_ALPHABET.findIndex((candidate, i) => i > index && available(candidate));
      if (next >= 0) return next;
      return Math.max(0, WORD_GUESS_ALPHABET.findLastIndex(available));
    });
  }, []);

  const startRound = useCallback(
    (wordId: WordGuessWordId) => {
      const roundId = createWordGuessRoundId();
      applyRound(roundId, wordId);
      if (shared) {
        sendWordGuessMessage({ type: "word-guess.start", roundId, wordId });
      }
    },
    [applyRound, sendWordGuessMessage, shared],
  );

  const guessLetter = useCallback(
    (letter: string) => {
      const current = roundRef.current;
      if (
        current.guessedLetters.includes(letter) ||
        wordGuessOutcome(
          wordGuessWord(current.wordId).word,
          current.guessedLetters,
        ) !== "playing"
      ) {
        return;
      }

      applyGuess(current.id, letter);
      if (shared) {
        sendWordGuessMessage({
          type: "word-guess.guess",
          roundId: current.id,
          letter,
        });
      }
    },
    [applyGuess, sendWordGuessMessage, shared],
  );

  const selectAvailableLetter = useCallback((direction: -1 | 1) => {
    setSelectedLetterIndex((current) => {
      let next = current;
      for (let step = 0; step < WORD_GUESS_ALPHABET.length; step += 1) {
        next = Math.max(
          0,
          Math.min(WORD_GUESS_ALPHABET.length - 1, next + direction),
        );
        if (!roundRef.current.guessedLetters.includes(WORD_GUESS_ALPHABET[next])) {
          return next;
        }
        if (next === 0 || next === WORD_GUESS_ALPHABET.length - 1) break;
      }
      return current;
    });
  }, []);

  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  useEffect(() => {
    if (!wordGuessMessage) return;
    if (wordGuessMessage.type === "word-guess.start") {
      applyRound(wordGuessMessage.roundId, wordGuessMessage.wordId);
    } else if (wordGuessMessage.type === "word-guess.guess") {
      applyGuess(wordGuessMessage.roundId, wordGuessMessage.letter);
    }
  }, [applyGuess, applyRound, wordGuessMessage]);

  useEffect(() => {
    if (!shared) return;
    if (!remoteRoundAtMountRef.current) {
      const current = roundRef.current;
      sendWordGuessMessage({
        type: "word-guess.start",
        roundId: current.id,
        wordId: current.wordId,
      });
    }

    return () => {
      sendWordGuessMessage({ type: "word-guess.stop" });
    };
  }, [sendWordGuessMessage, shared]);

  useEffect(() => {
    if (!selectionNavigation || outcome !== "playing") return;
    letterRefs.current[selectedLetterIndex]?.focus();
  }, [selectionNavigation, outcome, selectedLetterIndex]);

  useRegisterActiveAppControls({
    id: "word_guess",
    label: "Wortraten",
    previous: () => {
      selectAvailableLetter(-1);
      return { message: "Der vorherige Buchstabe ist ausgewählt." };
    },
    next: () => {
      selectAvailableLetter(1);
      return { message: "Der nächste Buchstabe ist ausgewählt." };
    },
    actions: [
      {
        id: "guess_selected_letter",
        description: "Rät den aktuell ausgewählten Buchstaben.",
        execute: () => {
          guessLetter(selectedLetter);
          return { message: `Der Buchstabe ${selectedLetter} wurde gewählt.` };
        },
      },
      {
        id: "guess_letter",
        description: "Rät einen eindeutig genannten Buchstaben.",
        parameters: {
          type: "object",
          properties: {
            letter: { type: "string", enum: WORD_GUESS_ALPHABET },
          },
          required: ["letter"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (
            typeof args.letter !== "string" ||
            !WORD_GUESS_ALPHABET.includes(args.letter)
          ) {
            throw new Error("Dieser Buchstabe ist nicht verfügbar.");
          }
          return { letter: args.letter };
        },
        execute: ({ letter }) => {
          const requestedLetter = String(letter);
          if (roundRef.current.guessedLetters.includes(requestedLetter)) {
            return {
              ok: false as const,
              error: {
                code: "already_guessed",
                message: `Der Buchstabe ${requestedLetter} wurde bereits gewählt.`,
              },
            };
          }
          guessLetter(requestedLetter);
          return { message: `Der Buchstabe ${requestedLetter} wurde gewählt.` };
        },
      },
      {
        id: "new_word",
        description: "Beginnt eine neue Runde mit einem neuen Wort.",
        execute: () => {
          startRound(nextWordGuessWordId(round.wordId));
          return { message: "Eine neue Runde Wortraten wurde gestartet." };
        },
      },
    ],
    getState: () => ({
      mode: shared ? "gemeinsam im Videoanruf" : "allein",
      hint: entry.hint,
      visibleWord: [...entry.word]
        .map((letter) =>
          outcome === "lost" || round.guessedLetters.includes(letter)
            ? letter
            : "_",
        )
        .join(" "),
      incorrectLetters,
      selectedLetter,
      guessedLetters: round.guessedLetters,
      availableLetters: WORD_GUESS_ALPHABET.filter(
        (letter) => !round.guessedLetters.includes(letter),
      ),
      remainingMistakes,
      result: outcome,
    }),
    getNavigation: () => ({
      kind: "item",
      current: selectedLetterIndex + 1,
      total: WORD_GUESS_ALPHABET.length,
      currentLabel: selectedLetter,
      previousLabel: WORD_GUESS_ALPHABET[selectedLetterIndex - 1] || null,
      nextLabel: WORD_GUESS_ALPHABET[selectedLetterIndex + 1] || null,
      hasPrevious: selectedLetterIndex > 0,
      hasNext: selectedLetterIndex < WORD_GUESS_ALPHABET.length - 1,
    }),
  });

  return (
    <main className={styles.app}>
      {outcome === "playing" ? (
        <DeviceShortcuts
          previous={() => selectAvailableLetter(-1)}
          next={() => selectAvailableLetter(1)}
          enter={() => guessLetter(selectedLetter)}
        />
      ) : null}

      <section className={styles.board} aria-live="polite">
        <div className={styles.hint}>
          <span>{t("Dein Hinweis")}</span>
          <h1>{entry.hint}</h1>
        </div>

        <div
          className={styles.word}
          aria-label={`Gesuchtes Wort: ${[...entry.word]
            .map((letter) =>
              outcome === "lost" || round.guessedLetters.includes(letter)
                ? letter
                : "noch offen",
            )
            .join(", ")}`}
        >
          {[...entry.word].map((letter, index) => {
            const visible =
              outcome === "lost" || round.guessedLetters.includes(letter);
            return (
              <span
                key={`${letter}-${index}`}
                className={visible ? styles.letterVisible : ""}
                aria-hidden="true"
              >
                {visible ? letter : ""}
              </span>
            );
          })}
        </div>

        <div className={styles.statusRow}>
          <div className={styles.mistakes}>
            <span>Fehlversuche: {incorrectLetters.length} von {WORD_GUESS_MAX_MISTAKES}</span>
            <div aria-hidden="true">
              {Array.from({ length: WORD_GUESS_MAX_MISTAKES }, (_, index) => (
                <i
                  key={index}
                  className={index < incorrectLetters.length ? styles.mistakeUsed : ""}
                />
              ))}
            </div>
          </div>
          <p className={styles.feedback}>
            {outcome === "won" ? (
              <><AppIcon icon={IconCheck} /> Richtig! Das Wort ist {entry.word}.</>
            ) : outcome === "lost" ? (
              <>Das Wort war {entry.word}. Versuch ein neues.</>
            ) : incorrectLetters.length ? (
              <>Nicht im Wort: <strong>{incorrectLetters.join(", ")}</strong></>
            ) : (
              <>{entry.word.length} Buchstaben gesucht</>
            )}
          </p>
        </div>
      </section>

      {outcome === "playing" ? (
        <section className={styles.letterSelection} aria-label="Buchstaben auswählen">
          <div className={styles.instructions}>
            <p>{t("Wähle unten Buchstaben, um das Wort zu finden.")}</p>
            <p>Richtige Buchstaben erscheinen in den Lücken.</p>
          </div>
          <div className={styles.keyboard}>
            {WORD_GUESS_ALPHABET.map((letter, index) => {
              const used = round.guessedLetters.includes(letter);
              return (
                <AccessibleButton
                  key={letter}
                  ref={(element) => {
                    letterRefs.current[index] = element;
                  }}
                  type="button"
                  intent={
                    selectionNavigation && selectedLetterIndex === index
                      ? "primary"
                      : "neutral"
                  }
                  className={styles.letterButton}
                  disabled={used}
                  aria-label={used ? `${letter}, bereits gewählt` : `Buchstabe ${letter}`}
                  onFocus={() => setSelectedLetterIndex(index)}
                  onClick={() => guessLetter(letter)}
                >
                  {letter}
                </AccessibleButton>
              );
            })}
          </div>
        </section>
      ) : (
        <AccessibleButton
          type="button"
          intent="primary"
          role="enter"
          className={styles.newRoundButton}
          icon={<AppIcon icon={IconRotateClockwise} />}
          onClick={() => startRound(nextWordGuessWordId(round.wordId))}
        >
          Neues Wort
        </AccessibleButton>
      )}
    </main>
  );
}
