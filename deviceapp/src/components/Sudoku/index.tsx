import { useDeviceText } from "@/components/DeviceAddress/context";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { IconEraser, IconUser, IconUsers } from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  ChoiceNavigation,
  ChoicePanel,
  DeviceShortcuts,
  AccessibleButton,
  ReturnButton,
  ScreenState,
  ActionGroup,
  SelectableCard,
  SelectableGrid,
  Pressable,
} from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useVideoCall } from "@/components/VideoCall";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import {
  getSudokuConflicts,
  isSudokuComplete,
  nextSudokuPuzzle,
  sudokuValues,
  type SudokuPuzzle,
} from "./sudokuModel";
import { sudokuOperationId } from "./sudokuProtocol";
import styles from "./sudoku.module.scss";

type SudokuMode = "solo" | "shared";
type SudokuScreen = "mode" | "game";

function firstEditableCell(puzzle: string) {
  const index = puzzle.indexOf("0");
  return index >= 0 ? index : 0;
}

export default function SudokuApp({ onReturn }: { onReturn: () => void }) {
  const t = useDeviceText();
  const {
    callState,
    sudokuSession,
    sendSudokuMessage,
  } = useVideoCall();
  const selectionNavigation = useSelectionNavigation();
  const [screen, setScreen] = useState<SudokuScreen>(
    sudokuSession.active ? "game" : "mode",
  );
  const [mode, setMode] = useState<SudokuMode>(
    sudokuSession.active ? "shared" : "solo",
  );
  const [selectedMode, setSelectedMode] = useState<SudokuMode>("solo");
  const [soloPuzzle, setSoloPuzzle] = useState<SudokuPuzzle>(() =>
    nextSudokuPuzzle(),
  );
  const [soloValues, setSoloValues] = useState<number[]>(() =>
    sudokuValues(soloPuzzle.puzzle),
  );
  const [selectedCell, setSelectedCell] = useState(() =>
    firstEditableCell(
      sudokuSession.active ? sudokuSession.puzzle : soloPuzzle.puzzle,
    ),
  );
  const [status, setStatus] = useState("");
  const [choosingNumber, setChoosingNumber] = useState(false);
  const [confirmReturn, setConfirmReturn] = useState(false);
  const [leaveSelected, setLeaveSelected] = useState(false);
  const continueRef = useRef<HTMLButtonElement>(null);
  const leaveRef = useRef<HTMLButtonElement>(null);
  const modeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeSessionIdRef = useRef<string | null>(
    sudokuSession.active ? sudokuSession.sessionId : null,
  );

  const canPlayTogether =
    callState.phase === "active" && !callState.isMock && Boolean(callState.contact);
  const shared = mode === "shared" && sudokuSession.active;
  const puzzle = shared ? sudokuSession.puzzle : soloPuzzle.puzzle;
  const values = shared ? sudokuSession.values : soloValues;
  const conflicts = useMemo(() => getSudokuConflicts(values), [values]);
  const complete = isSudokuComplete(values);
  const hasEntries = values.some((value, index) => puzzle[index] === "0" && value !== 0);

  useEffect(() => {
    if (confirmReturn) {
      (leaveSelected ? leaveRef : continueRef).current?.focus();
    }
  }, [confirmReturn, leaveSelected]);
  const editableCells = useMemo(
    () =>
      Array.from({ length: 81 }, (_, index) => index).filter(
        (index) => puzzle[index] === "0",
      ),
    [puzzle],
  );
  const selectedEditableIndex = editableCells.indexOf(selectedCell);

  useEffect(() => {
    if (!sudokuSession.active) return;
    activeSessionIdRef.current = sudokuSession.sessionId;
    setMode("shared");
    setScreen("game");
  }, [sudokuSession.active, sudokuSession.sessionId]);

  useEffect(() => {
    setSelectedCell(firstEditableCell(puzzle));
    setStatus("");
  }, [puzzle]);

  useEffect(() => {
    if (screen !== "mode") return;
    if (!canPlayTogether && selectedMode === "shared") {
      setSelectedMode("solo");
      return;
    }
    if (!selectionNavigation) return;
    const selectedIndex = selectedMode === "solo" ? 0 : 1;
    modeRefs.current[selectedIndex]?.focus();
  }, [canPlayTogether, selectionNavigation, screen, selectedMode]);

  useEffect(
    () => () => {
      const sessionId = activeSessionIdRef.current;
      if (sessionId) {
        sendSudokuMessage({ type: "sudoku-session.stop", sessionId });
      }
    },
    [sendSudokuMessage],
  );

  const chooseSolo = useCallback(() => {
    const nextPuzzle = nextSudokuPuzzle();
    activeSessionIdRef.current = null;
    setMode("solo");
    setSoloPuzzle(nextPuzzle);
    setSoloValues(sudokuValues(nextPuzzle.puzzle));
    setScreen("game");
  }, []);

  const chooseShared = useCallback(() => {
    if (!canPlayTogether) {
      setStatus("Starte zuerst einen Videoanruf, um gemeinsam zu spielen.");
      return;
    }
    const nextPuzzle = nextSudokuPuzzle();
    const sessionId = sudokuOperationId();
    const sent = sendSudokuMessage({
      type: "sudoku-session.start",
      sessionId,
      puzzleId: nextPuzzle.id,
      puzzle: nextPuzzle.puzzle,
    });
    if (!sent) {
      setStatus("Das gemeinsame Spiel konnte noch nicht gestartet werden.");
      return;
    }
    activeSessionIdRef.current = sessionId;
    setMode("shared");
    setScreen("game");
  }, [canPlayTogether, sendSudokuMessage]);

  const openSelectedMode = useCallback(() => {
    if (selectedMode === "shared") chooseShared();
    else chooseSolo();
  }, [chooseShared, chooseSolo, selectedMode]);

  const setCellValue = useCallback(
    (value: number) => {
      if (puzzle[selectedCell] !== "0" || complete) return;
      if (shared && sudokuSession.sessionId) {
        const sent = sendSudokuMessage({
          type: "sudoku-session.set",
          sessionId: sudokuSession.sessionId,
          cell: selectedCell,
          value,
          operationId: sudokuOperationId(),
        });
        if (!sent) setStatus("Die Zahl konnte nicht übertragen werden.");
        return;
      }
      setSoloValues((current) => {
        const next = [...current];
        next[selectedCell] = value;
        return next;
      });
    },
    [complete, puzzle, selectedCell, sendSudokuMessage, shared, sudokuSession.sessionId],
  );

  useEffect(() => {
    if (screen !== "game" || confirmReturn) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        setCellValue(Number(event.key));
      } else if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        setCellValue(0);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmReturn, screen, setCellValue]);

  const moveSelectedCell = useCallback(
    (offset: number) => {
      if (editableCells.length === 0) return;
      const currentIndex = Math.max(0, editableCells.indexOf(selectedCell));
      const nextIndex = Math.max(
        0,
        Math.min(editableCells.length - 1, currentIndex + offset),
      );
      setSelectedCell(editableCells[nextIndex]);
    },
    [editableCells, selectedCell],
  );

  const checkPuzzle = useCallback(() => {
    if (complete) {
      setStatus("Geschafft! Alle Zahlen sind richtig eingetragen.");
    } else if (conflicts.size > 0) {
      setStatus("Einige Zahlen passen noch nicht. Die roten Felder helfen dir.");
    } else {
      const emptyCount = values.filter((value) => value === 0).length;
      setStatus(`Sieht gut aus. Noch ${emptyCount} ${emptyCount === 1 ? "Feld" : "Felder"}.`);
    }
  }, [complete, conflicts.size, values]);

  const leaveGame = useCallback(() => {
    setConfirmReturn(false);
    if (screen === "mode") {
      onReturn();
      return;
    }
    if (shared && sudokuSession.sessionId) {
      sendSudokuMessage({
        type: "sudoku-session.stop",
        sessionId: sudokuSession.sessionId,
      });
      activeSessionIdRef.current = null;
      onReturn();
      return;
    }
    setScreen("mode");
    setMode("solo");
    setStatus("");
  }, [onReturn, screen, sendSudokuMessage, shared, sudokuSession.sessionId]);

  const handleReturn = useCallback(() => {
    if (choosingNumber) {
      setChoosingNumber(false);
    } else if (confirmReturn) {
      setConfirmReturn(false);
    } else if (screen === "game" && hasEntries) {
      setLeaveSelected(false);
      setConfirmReturn(true);
    } else {
      leaveGame();
    }
  }, [choosingNumber, confirmReturn, hasEntries, leaveGame, screen]);

  useRegisterActiveAppControls({
    id: "sudoku",
    label: "Sudoku",
    back:
      screen === "game"
        ? () => {
            handleReturn();
            return { message: confirmReturn ? "Du spielst weiter." : hasEntries ? "Bitte bestätige, ob du das Sudoku verlassen möchtest." : "Die vorherige Sudoku-Ansicht wird geöffnet." };
          }
        : undefined,
    previous: confirmReturn
      ? () => { setLeaveSelected(false); return { message: "Weiterspielen ausgewählt." }; }
      : screen === "game"
        ? () => {
            moveSelectedCell(-1);
            return { message: "Vorheriges freies Feld ausgewählt." };
          }
        : () => {
            setSelectedMode("solo");
            return { message: "Alleine spielen ist ausgewählt." };
          },
    next: confirmReturn
      ? () => { setLeaveSelected(true); return { message: "Spiel verlassen ausgewählt." }; }
      : screen === "game"
        ? () => {
            moveSelectedCell(1);
            return { message: "Nächstes freies Feld ausgewählt." };
          }
        : () => {
            if (!canPlayTogether) {
              return {
                ok: false as const,
                error: {
                  code: "unavailable",
                  message: "Gemeinsames Sudoku ist nur in einem Videoanruf verfügbar.",
                },
              };
            }
            setSelectedMode("shared");
            return { message: "Gemeinsam spielen ist ausgewählt." };
          },
    actions: confirmReturn
      ? [
          { id: "open_selected", description: "Bestätigt die ausgewählte Aktion der Warnung.", execute: () => {
            if (leaveSelected) leaveGame();
            else setConfirmReturn(false);
            return { message: leaveSelected ? "Das Sudoku wurde verlassen." : "Du spielst weiter." };
          } },
          { id: "continue", description: "Schließt die Warnung und spielt weiter.", execute: () => {
            setConfirmReturn(false);
            return { message: "Du spielst weiter." };
          } },
          { id: "leave", description: "Verlässt das Sudoku nur nach ausdrücklicher Bestätigung.", execute: () => {
            leaveGame();
            return { message: "Das Sudoku wurde verlassen." };
          } },
        ]
      : screen === "mode"
        ? [
            {
              id: "open_selected",
              description: "Startet die aktuell ausgewählte Sudoku-Spielart.",
              execute: () => {
                if (selectedMode === "shared" && !canPlayTogether) {
                  return {
                    ok: false as const,
                    error: {
                      code: "unavailable",
                      message:
                        "Gemeinsames Sudoku ist nur in einem Videoanruf verfügbar.",
                    },
                  };
                }
                openSelectedMode();
                return {
                  message:
                    selectedMode === "shared"
                      ? "Das gemeinsame Sudoku wird gestartet."
                      : "Das Sudoku wird gestartet.",
                };
              },
            },
          ]
        : [
            {
              id: "set_cell",
              description:
                "Trägt in ein eindeutig genanntes bearbeitbares Sudoku-Feld eine Zahl ein oder löscht es mit 0.",
              parameters: {
                type: "object",
                properties: {
                  row: { type: "integer", minimum: 1, maximum: 9 },
                  column: { type: "integer", minimum: 1, maximum: 9 },
                  value: { type: "integer", minimum: 0, maximum: 9 },
                },
                required: ["row", "column", "value"],
                additionalProperties: false,
              },
              parseArguments: (args) => {
                for (const key of ["row", "column", "value"] as const) {
                  if (typeof args[key] !== "number" || !Number.isInteger(args[key])) {
                    throw new Error("Zeile, Spalte und Zahl müssen ganze Zahlen sein.");
                  }
                }
                return {
                  row: args.row,
                  column: args.column,
                  value: args.value,
                };
              },
              execute: ({ row, column, value }) => {
                const rowNumber = Number(row);
                const columnNumber = Number(column);
                const cellValue = Number(value);
                const cell = (rowNumber - 1) * 9 + columnNumber - 1;
                if (
                  rowNumber < 1 ||
                  rowNumber > 9 ||
                  columnNumber < 1 ||
                  columnNumber > 9 ||
                  cellValue < 0 ||
                  cellValue > 9 ||
                  puzzle[cell] !== "0"
                ) {
                  return {
                    ok: false as const,
                    error: {
                      code: "not_editable",
                      message: "Dieses Sudoku-Feld kann nicht geändert werden.",
                    },
                  };
                }
                setSelectedCell(cell);
                if (shared && sudokuSession.sessionId) {
                  const sent = sendSudokuMessage({
                    type: "sudoku-session.set",
                    sessionId: sudokuSession.sessionId,
                    cell,
                    value: cellValue,
                    operationId: sudokuOperationId(),
                  });
                  if (!sent) {
                    return {
                      ok: false as const,
                      error: {
                        code: "send_failed",
                        message: "Die Zahl konnte nicht übertragen werden.",
                      },
                    };
                  }
                } else {
                  setSoloValues((current) => {
                    const next = [...current];
                    next[cell] = cellValue;
                    return next;
                  });
                }
                return {
                  message:
                    cellValue === 0
                      ? `Zeile ${rowNumber}, Spalte ${columnNumber} wurde geleert.`
                      : `${cellValue} wurde in Zeile ${rowNumber}, Spalte ${columnNumber} eingetragen.`,
                };
              },
            },
            {
              id: "check",
              description: "Prüft den aktuellen Sudoku-Zwischenstand.",
              execute: () => {
                checkPuzzle();
                return {
                  message: complete
                    ? "Geschafft! Alle Zahlen sind richtig eingetragen."
                    : conflicts.size > 0
                      ? "Einige Zahlen passen noch nicht."
                      : `Sieht gut aus. Noch ${values.filter((value) => value === 0).length} Felder.`,
                };
              },
            },
          ],
    getState: () => ({
      screen: confirmReturn ? "leave_confirmation" : screen,
      mode: shared ? "gemeinsam im Videoanruf" : "allein",
      completed: complete,
      emptyCells: values.filter((value) => value === 0).length,
      selectedField:
        screen === "game"
          ? {
              row: Math.floor(selectedCell / 9) + 1,
              column: (selectedCell % 9) + 1,
              value: values[selectedCell],
            }
          : null,
      selectedMode: screen === "mode" ? selectedMode : null,
    }),
    getNavigation: () => confirmReturn ? ({
      kind: "item",
      current: leaveSelected ? 2 : 1,
      total: 2,
      currentLabel: leaveSelected ? "Spiel verlassen" : "Weiterspielen",
      previousLabel: null,
      nextLabel: null,
      hasPrevious: leaveSelected,
      hasNext: !leaveSelected,
    }) : ({
      kind: screen === "game" ? "field" : "item",
      current:
        screen === "game"
          ? Math.max(0, selectedEditableIndex) + 1
          : selectedMode === "solo"
            ? 1
            : 2,
      total: screen === "game" ? editableCells.length : 2,
      currentLabel:
        screen === "game"
          ? `Zeile ${Math.floor(selectedCell / 9) + 1}, Spalte ${(selectedCell % 9) + 1}`
          : selectedMode === "solo"
            ? "Alleine spielen"
            : "Gemeinsam spielen",
      previousLabel: null,
      nextLabel: null,
      hasPrevious:
        screen === "game"
          ? selectedEditableIndex > 0
          : selectedMode === "shared",
      hasNext:
        screen === "game"
          ? selectedEditableIndex >= 0 &&
            selectedEditableIndex < editableCells.length - 1
          : selectedMode === "solo" && canPlayTogether,
    }),
  });

  return (
    <section className={styles.app} aria-label="Sudoku">
      <ReturnButton
        onReturn={handleReturn}
        ariaLabel={
          confirmReturn || choosingNumber ? "Zurück zum Sudoku" : screen === "game" && !shared
            ? "Zurück zur Spielauswahl"
            : "Zurück zum Hauptmenü"
        }
      />

      {confirmReturn ? (
        <main className={styles.confirmScreen}>
          <ScreenState
            kind="info"
            title="Sudoku verlassen?"
            description={t("Du hast schon Zahlen eingetragen. Wenn du das Spiel verlässt, geht dein Fortschritt verloren.")}
            headingLevel={1}
            action={
              <ActionGroup>
                <AccessibleButton ref={continueRef} intent="primary" onFocus={() => setLeaveSelected(false)} onClick={() => setConfirmReturn(false)}>
                  Weiterspielen
                </AccessibleButton>
                <AccessibleButton ref={leaveRef} intent="danger" onFocus={() => setLeaveSelected(true)} onClick={leaveGame}>
                  Spiel verlassen
                </AccessibleButton>
              </ActionGroup>
            }
          />
          <DeviceShortcuts
            previous={!leaveSelected ? undefined : () => setLeaveSelected(false)}
            next={leaveSelected ? undefined : () => setLeaveSelected(true)}
            enter={() => leaveSelected ? leaveGame() : setConfirmReturn(false)}
          />
        </main>
      ) : screen === "mode" ? (
        <main className={styles.modeScreen}>
          <ChoicePanel title="Sudoku" hint={
            <p className={styles.status} role="status">{t(status || "Wie möchtest du spielen?")}</p>
          }>
            <SelectableGrid ariaLabel="Spielart" className={styles.modeGrid}>
              <SelectableCard
                ref={(element) => {
                  modeRefs.current[0] = element;
                }}
                title="Alleine spielen"
                description={t("Löse das Rätsel in deinem eigenen Tempo.")}
                media={<AppIcon icon={IconUser} />}
                selected={selectedMode === "solo"}
                onFocus={() => setSelectedMode("solo")}
                onClick={chooseSolo}
              />
              <SelectableCard
                ref={(element) => {
                  modeRefs.current[1] = element;
                }}
                title="Gemeinsam im Videochat"
                description={
                  canPlayTogether
                    ? `Mit ${callState.contact?.name || t("deinem Kumpel")} am selben Rätsel knobeln.`
                    : t("Starte zuerst einen Videoanruf.")
                }
                meta={canPlayTogether ? "Videoanruf verbunden" : "Gerade nicht verfügbar"}
                media={<AppIcon icon={IconUsers} />}
                selected={selectedMode === "shared"}
                onFocus={() => setSelectedMode("shared")}
                onClick={chooseShared}
                disabled={!canPlayTogether}
              />
            </SelectableGrid>
          </ChoicePanel>
          <ChoiceNavigation
            label="Spielart auswählen"
            title={selectedMode === "solo" ? "Alleine spielen" : "Gemeinsam im Videochat"}
            count={canPlayTogether ? 2 : 1}
            index={selectedMode === "solo" ? 0 : 1}
            onMove={position => setSelectedMode(position ? "shared" : "solo")}
            onSelect={openSelectedMode}
          />
        </main>
      ) : (
        <main className={styles.gameScreen}>
          {!choosingNumber && <DeviceShortcuts
            previous={selectedEditableIndex <= 0 ? undefined : () => moveSelectedCell(-1)}
            next={selectedEditableIndex >= editableCells.length - 1 ? undefined : () => moveSelectedCell(1)}
            enter={() => setChoosingNumber(true)}
          />}

          <div className={styles.gameLayout}>
            <div
              className={styles.board}
              data-device-skip=""
              role="grid"
              aria-label="Sudoku-Spielfeld"
              aria-rowcount={9}
              aria-colcount={9}
            >
              {values.map((value, index) => {
                const row = Math.floor(index / 9);
                const column = index % 9;
                const selectedRow = Math.floor(selectedCell / 9);
                const selectedColumn = selectedCell % 9;
                const isGiven = puzzle[index] !== "0";
                const isSelected = selectedCell === index;
                const isRelated =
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
                      isGiven ? styles.given : "",
                      isRelated ? styles.related : "",
                      isSelected ? styles.selected : "",
                      conflicts.has(index) ? styles.conflict : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => {
                      if (!isGiven) { setChoosingNumber(false); setSelectedCell(index); }
                    }}
                    disabled={isGiven}
                    aria-selected={isSelected}
                    aria-label={`Zeile ${row + 1}, Spalte ${column + 1}, ${
                      value === 0 ? "leer" : value
                    }${isGiven ? ", vorgegeben" : ""}`}
                  >
                    {value || ""}
                  </Pressable>
                );
              })}
            </div>

            <aside className={styles.controls} aria-label="Zahlen und Aktionen">
              <div>
                <h2>{selectionNavigation && !choosingNumber ? "Feld auswählen" : "Zahl auswählen"}</h2>
                <p>
                  Feld: Zeile {Math.floor(selectedCell / 9) + 1}, Spalte{" "}
                  {(selectedCell % 9) + 1}
                </p>
              </div>
              <div className={styles.numberPad}>
                {Array.from({ length: 9 }, (_, index) => index + 1).map((number) => (
                  <AccessibleButton
                    key={number}
                    type="button"
                    intent="primary"
                    className={styles.numberButton}
                    onClick={() => { setCellValue(number); setChoosingNumber(false); }}
                    aria-label={`${number} eintragen`}
                    disabled={complete}
                  >
                    {number}
                  </AccessibleButton>
                ))}
              </div>
              <div className={styles.actions}>
                <AccessibleButton
                  type="button"
                  intent="neutral"
                  className={styles.eraseButton}
                  icon={<AppIcon icon={IconEraser} />}
                  iconReverse
                  onClick={() => { setCellValue(0); setChoosingNumber(false); }}
                  disabled={complete || values[selectedCell] === 0}
                >
                  Löschen
                </AccessibleButton>
                <AccessibleButton type="button" intent="confirm" onClick={() => { checkPuzzle(); setChoosingNumber(false); }}>
                  Prüfen
                </AccessibleButton>
              </div>
              <p
                className={`${styles.status} ${complete ? styles.success : ""}`}
                role="status"
                aria-live="polite"
              >
                {complete
                  ? "Geschafft! Das Sudoku ist gelöst."
                  : t(status || "Fülle jede Zeile, Spalte und jedes Quadrat mit 1 bis 9.")}
              </p>
            </aside>
          </div>
        </main>
      )}
    </section>
  );
}
