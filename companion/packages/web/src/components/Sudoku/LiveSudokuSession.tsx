import { Actions, Button, Hint, Pressable } from "ui";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconEraser, IconTable, IconX } from "@tabler/icons-react";
import {
  getSudokuConflicts,
  isSudokuComplete,
  nextSudokuPuzzle,
} from "./sudokuModel";
import {
  sudokuOperationId,
  type SudokuSessionMessage,
  type SudokuSessionState,
} from "./sudokuProtocol";
import styles from "./sudoku.module.scss";

type LiveSudokuSessionProps = {
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  audioOutputDeviceId: string;
  peerLabel: string;
  session: SudokuSessionState;
  sendMessage: (message: SudokuSessionMessage) => boolean;
  onClose: () => void;
};

export default function LiveSudokuSession({
  remoteStream,
  localStream,
  audioOutputDeviceId,
  peerLabel,
  session,
  sendMessage,
  onClose,
}: LiveSudokuSessionProps) {
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const [selectedCell, setSelectedCell] = useState(() =>
    Math.max(0, session.puzzle.indexOf("0")),
  );
  const [status, setStatus] = useState("");
  const conflicts = useMemo(
    () => getSudokuConflicts(session.values),
    [session.values],
  );
  const complete = isSudokuComplete(session.values);

  useEffect(() => {
    setSelectedCell(Math.max(0, session.puzzle.indexOf("0")));
    setStatus("");
  }, [session.puzzle]);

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

  const setCellValue = (value: number) => {
    if (!session.sessionId || session.puzzle[selectedCell] !== "0" || complete) return;
    if (!sendMessage({
      type: "sudoku-session.set",
      sessionId: session.sessionId,
      cell: selectedCell,
      value,
      operationId: sudokuOperationId(),
    })) {
      setStatus("Die Zahl konnte nicht übertragen werden.");
    }
  };

  const startNewPuzzle = () => {
    if (!session.sessionId) return;
    const puzzle = nextSudokuPuzzle(session.puzzleId);
    if (!sendMessage({
      type: "sudoku-session.reset",
      sessionId: session.sessionId,
      puzzleId: puzzle.id,
      puzzle: puzzle.puzzle,
      operationId: sudokuOperationId(),
    })) {
      setStatus("Das neue Rätsel konnte nicht übertragen werden.");
    }
  };

  const checkPuzzle = () => {
    if (complete) setStatus("Geschafft! Das Sudoku ist gelöst.");
    else if (conflicts.size > 0) setStatus("Einige Zahlen passen noch nicht.");
    else {
      const emptyCount = session.values.filter((value) => value === 0).length;
      setStatus(`Sieht gut aus. Noch ${emptyCount} ${emptyCount === 1 ? "Feld" : "Felder"}.`);
    }
  };

  return (
    <main className={styles.liveSession}>
      <header className={styles.header}>
        <span className={styles.icon} aria-hidden="true">
          <AppIcon icon={IconTable} />
        </span>
        <div>
          <p>Gemeinsam mit {peerLabel}</p>
          <h1>Sudoku</h1>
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

      <div className={styles.layout}>
        <div
          className={styles.board}
          role="grid"
          aria-label="Gemeinsames Sudoku-Spielfeld"
          aria-rowcount={9}
          aria-colcount={9}
        >
          {session.values.map((value, index) => {
            const row = Math.floor(index / 9);
            const column = index % 9;
            const selectedRow = Math.floor(selectedCell / 9);
            const selectedColumn = selectedCell % 9;
            const given = session.puzzle[index] !== "0";
            const selected = selectedCell === index;
            const related =
              row === selectedRow ||
              column === selectedColumn ||
              (Math.floor(row / 3) === Math.floor(selectedRow / 3) &&
                Math.floor(column / 3) === Math.floor(selectedColumn / 3));
            return (
              <Pressable
                key={index}
                type="button"
                role="gridcell"
                className={[
                  styles.cell,
                  given ? styles.given : "",
                  related ? styles.related : "",
                  selected ? styles.selected : "",
                  conflicts.has(index) ? styles.conflict : "",
                ].filter(Boolean).join(" ")}
                disabled={given}
                onClick={() => {
                  if (!given) setSelectedCell(index);
                }}
                aria-selected={selected}
                aria-label={`Zeile ${row + 1}, Spalte ${column + 1}, ${value || "leer"}${given ? ", vorgegeben" : ""}`}
              >
                {value || ""}
              </Pressable>
            );
          })}
        </div>

        <aside className={styles.controls} aria-label="Zahlen und Aktionen">
          <div>
            <h2>Zahl auswählen</h2>
            <p>Zeile {Math.floor(selectedCell / 9) + 1}, Spalte {(selectedCell % 9) + 1}</p>
          </div>
          <div className={styles.numberPad}>
            {Array.from({ length: 9 }, (_, index) => index + 1).map((number) => (
              <Pressable
                key={number}
                type="button"
                className={styles.numberButton}
                onClick={() => setCellValue(number)}
                disabled={complete}
              >
                {number}
              </Pressable>
            ))}
          </div>
          <Button type="button"
            kind="secondary"
            onClick={() => setCellValue(0)}
            disabled={complete || session.values[selectedCell] === 0}>
            <AppIcon icon={IconEraser} /> Löschen
          </Button>
          <Actions>
            <Button kind="secondary" type="button" onClick={startNewPuzzle}>Neues Rätsel</Button>
            <Button kind="primary" type="button" onClick={checkPuzzle}>Prüfen</Button>
          </Actions>
          <Hint className={`${styles.status} ${complete ? styles.success : ""}`} role="status" aria-live="polite">
            {complete ? "Geschafft! Das Sudoku ist gelöst." : status || "Ihr seht und bearbeitet dasselbe Rätsel."}
          </Hint>
        </aside>
      </div>
    </main>
  );
}

