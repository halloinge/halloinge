import { Button, Hint, Pressable } from "ui";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconCheck, IconRotateClockwise, IconTypography, IconX } from "@tabler/icons-react";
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
import styles from "./styles.module.scss";

type LiveWordGuessGameProps = {
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  audioOutputDeviceId: string;
  peerLabel: string;
  message: WordGuessMessage | null;
  sendMessage: (message: WordGuessMessage) => boolean;
  onClose: () => void;
};

type RoundState = {
  id: string;
  wordId: WordGuessWordId;
  guessedLetters: string[];
};

function initialRound(message: WordGuessMessage | null): RoundState {
  if (message?.type === "word-guess.start") {
    return { id: message.roundId, wordId: message.wordId, guessedLetters: [] };
  }
  return { id: createWordGuessRoundId(), wordId: "sonne", guessedLetters: [] };
}

export default function LiveWordGuessGame({
  remoteStream,
  localStream,
  audioOutputDeviceId,
  peerLabel,
  message,
  sendMessage,
  onClose,
}: LiveWordGuessGameProps) {
  const remoteRoundAtMountRef = useRef(message?.type === "word-guess.start");
  const [round, setRound] = useState<RoundState>(() => initialRound(message));
  const roundRef = useRef(round);
  const [connectionStatus, setConnectionStatus] = useState("");
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const entry = wordGuessWord(round.wordId);
  const incorrectLetters = incorrectWordGuessLetters(
    entry.word,
    round.guessedLetters,
  );
  const outcome = wordGuessOutcome(entry.word, round.guessedLetters);

  const applyRound = useCallback((roundId: string, wordId: WordGuessWordId) => {
    if (roundRef.current.id === roundId) return;
    const nextRound = { id: roundId, wordId, guessedLetters: [] };
    roundRef.current = nextRound;
    setRound(nextRound);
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
  }, []);

  const startRound = useCallback(
    (wordId: WordGuessWordId) => {
      const roundId = createWordGuessRoundId();
      if (sendMessage({ type: "word-guess.start", roundId, wordId })) {
        applyRound(roundId, wordId);
        setConnectionStatus("");
      } else setConnectionStatus("Das neue Wort konnte nicht übertragen werden. Bitte erneut versuchen.");
    },
    [applyRound, sendMessage],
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
      if (sendMessage({ type: "word-guess.guess", roundId: current.id, letter })) {
        applyGuess(current.id, letter);
        setConnectionStatus("");
      } else setConnectionStatus("Der Buchstabe konnte nicht übertragen werden. Bitte erneut versuchen.");
    },
    [applyGuess, sendMessage],
  );

  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  useEffect(() => {
    if (!message) return;
    if (message.type === "word-guess.start") {
      applyRound(message.roundId, message.wordId);
    } else if (message.type === "word-guess.guess") {
      applyGuess(message.roundId, message.letter);
    }
  }, [applyGuess, applyRound, message]);

  useEffect(() => {
    if (remoteRoundAtMountRef.current) return;
    const current = roundRef.current;
    sendMessage({
      type: "word-guess.start",
      roundId: current.id,
      wordId: current.wordId,
    });
  }, [sendMessage]);

  useEffect(() => {
    const video = remoteVideoRef.current as
      | (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> })
      | null;
    if (!video) return;
    video.srcObject = remoteStream;
    void video.play().catch(() => undefined);
    if (video.setSinkId && audioOutputDeviceId) {
      void video.setSinkId(audioOutputDeviceId).catch(() => undefined);
    }
  }, [audioOutputDeviceId, remoteStream]);

  useEffect(() => {
    if (!localVideoRef.current) return;
    localVideoRef.current.srcObject = localStream;
    void localVideoRef.current.play().catch(() => undefined);
  }, [localStream]);

  return (
    <main className={styles.liveGame}>
      <header className={styles.header}>
        <span className={styles.icon} aria-hidden="true">
          <AppIcon icon={IconTypography} />
        </span>
        <div>
          <p>Gemeinsam mit {peerLabel}</p>
          <h1>Wortraten</h1>
        </div>
        <Button kind="secondary" type="button" onClick={onClose}>
          <AppIcon icon={IconX} />
          Schließen
        </Button>
      </header>

      <aside className={styles.videoBubble} aria-label="Laufender Videoanruf">
        {remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline />
        ) : (
          <span>Video wird verbunden …</span>
        )}
        {localStream ? (
          <video ref={localVideoRef} autoPlay muted playsInline />
        ) : null}
      </aside>

      <section className={styles.board} aria-live="polite">
        {connectionStatus ? <Hint role="status">{connectionStatus}</Hint> : null}
        <div className={styles.hint}>
          <span>Hinweis</span>
          <strong>{entry.hint}</strong>
        </div>

        <div className={styles.word} aria-label={`Gesuchtes Wort: ${[...entry.word]
          .map((letter) => outcome === "lost" || round.guessedLetters.includes(letter) ? letter : "noch offen")
          .join(", ")}`}>
          {[...entry.word].map((letter, index) => {
            const visible =
              outcome === "lost" || round.guessedLetters.includes(letter);
            return (
              <span key={`${letter}-${index}`} className={visible ? styles.letterVisible : ""} aria-hidden="true">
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
                <i key={index} data-used={index < incorrectLetters.length} />
              ))}
            </div>
          </div>
          <p>
            {outcome === "won" ? (
              <><AppIcon icon={IconCheck} /> Richtig! Das Wort ist {entry.word}.</>
            ) : outcome === "lost" ? (
              <>Das Wort war {entry.word}. Versucht einfach ein neues.</>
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
          <p className={styles.instructions}>Wählt unten Buchstaben, um das Wort zu finden.<br />Richtige Buchstaben erscheinen in den Lücken.</p>
          <div className={styles.keyboard}>
          {WORD_GUESS_ALPHABET.map((letter) => {
            const used = round.guessedLetters.includes(letter);
            return (
              <Pressable
                key={letter}
                type="button"
                disabled={used}
                aria-label={used ? `${letter}, bereits gewählt` : `Buchstabe ${letter}`}
                onClick={() => guessLetter(letter)}
              >
                {letter}
              </Pressable>
            );
          })}
          </div>
        </section>
      ) : (
        <Button type="button"
          large
          onClick={() => startRound(nextWordGuessWordId(round.wordId))}>
          <AppIcon icon={IconRotateClockwise} />
          Neues Wort
        </Button>
      )}
    </main>
  );
}
