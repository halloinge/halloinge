import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ChoiceNavigation,
  ChoicePanel,
  ReturnButton,
  SelectableCard,
  SelectableGrid,
} from "@/components/DeviceUI";
import { useDeviceControl, useRegisterActiveAppControls } from "../DeviceControl";
import { useVideoCall } from "../VideoCall";
import { useSelectionNavigation } from "@/lib/useExternalControllerEnabled";
import MusicInstrument from "./MusicInstrument";
import { MUSIC_INSTRUMENTS, musicInstrumentLabel } from "./instruments";
import type { MusicInstrumentId } from "./musicProtocol";
import styles from "./musicMakingApp.module.scss";

type MusicMakingAppProps = {
  view: "selection" | "player";
  onReturn: () => void;
  onOpenPlayer: () => void;
  onOpenSelection: () => void;
};

export default function MusicMakingApp({
  view,
  onReturn,
  onOpenPlayer,
  onOpenSelection,
}: MusicMakingAppProps) {
  const { playbackVolumePercent: effectiveVolumePercent } = useDeviceControl();
  const { callState, musicMessage, sendMusicMessage } = useVideoCall();
  const selectionNavigation = useSelectionNavigation();
  const [instrument, setInstrument] = useState<MusicInstrumentId>("piano");
  const appRef = useRef<HTMLElement | null>(null);
  const instrumentRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const shared = callState.phase === "active" && !callState.isMock;
  const selectedInstrumentIndex = MUSIC_INSTRUMENTS.findIndex(
    (candidate) => candidate.id === instrument,
  );

  const selectInstrumentAt = useCallback((index: number) => {
    const safeIndex = Math.max(0, Math.min(MUSIC_INSTRUMENTS.length - 1, index));
    setInstrument(MUSIC_INSTRUMENTS[safeIndex].id);
  }, []);

  const openInstrument = useCallback(
    (nextInstrument: MusicInstrumentId) => {
      setInstrument(nextInstrument);
      onOpenPlayer();
    },
    [onOpenPlayer],
  );

  const openSelectedInstrument = useCallback(() => {
    onOpenPlayer();
  }, [onOpenPlayer]);

  useEffect(() => {
    if (!shared) return;
    sendMusicMessage({ type: "music-session.start" });
    return () => {
      sendMusicMessage({ type: "music-session.stop" });
    };
  }, [sendMusicMessage, shared]);

  useEffect(() => {
    if (view !== "selection" || !selectionNavigation) return;
    instrumentRefs.current[selectedInstrumentIndex]?.focus();
  }, [selectionNavigation, selectedInstrumentIndex, view]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
    appRef.current?.scrollTo({ top: 0, left: 0 });
  }, [view]);

  useRegisterActiveAppControls({
    id: "music_making",
    label: "Musizieren",
    back:
      view === "player"
        ? () => {
            onOpenSelection();
            return { message: "Die Instrumentauswahl wird angezeigt." };
          }
        : undefined,
    previous:
      view === "selection"
        ? () => {
            const nextIndex = Math.max(0, selectedInstrumentIndex - 1);
            selectInstrumentAt(nextIndex);
            return {
              message: `${MUSIC_INSTRUMENTS[nextIndex].label} ist ausgewählt.`,
              state: { instrument: MUSIC_INSTRUMENTS[nextIndex].id },
            };
          }
        : undefined,
    next:
      view === "selection"
        ? () => {
            const nextIndex = Math.min(
              MUSIC_INSTRUMENTS.length - 1,
              selectedInstrumentIndex + 1,
            );
            selectInstrumentAt(nextIndex);
            return {
              message: `${MUSIC_INSTRUMENTS[nextIndex].label} ist ausgewählt.`,
              state: { instrument: MUSIC_INSTRUMENTS[nextIndex].id },
            };
          }
        : undefined,
    actions:
      view === "selection"
        ? [
            {
              id: "open_selected",
              description: "Öffnet das aktuell ausgewählte Instrument.",
              execute: () => {
                openSelectedInstrument();
                return {
                  message: `${musicInstrumentLabel(instrument)} wird geöffnet.`,
                };
              },
            },
            {
              id: "open_instrument",
              description:
                "Öffnet ein eindeutig genanntes Instrument: Klavier, Schlagzeug oder Glockenspiel.",
              parameters: {
                type: "object",
                properties: {
                  instrument: {
                    type: "string",
                    enum: MUSIC_INSTRUMENTS.map(({ id }) => id),
                  },
                },
                required: ["instrument"],
                additionalProperties: false,
              },
              parseArguments: (args) => {
                if (
                  typeof args.instrument !== "string" ||
                  !MUSIC_INSTRUMENTS.some(({ id }) => id === args.instrument)
                ) {
                  throw new Error("Dieses Instrument ist nicht verfügbar.");
                }
                return { instrument: args.instrument };
              },
              execute: ({ instrument: requestedInstrument }) => {
                const nextInstrument = requestedInstrument as MusicInstrumentId;
                openInstrument(nextInstrument);
                return {
                  message: `${musicInstrumentLabel(nextInstrument)} wird geöffnet.`,
                  state: { instrument: nextInstrument, view: "player" },
                };
              },
            },
          ]
        : [
            {
              id: "show_instruments",
              description: "Zeigt wieder die Instrumentauswahl.",
              execute: () => {
                onOpenSelection();
                return { message: "Die Instrumentauswahl wird angezeigt." };
              },
            },
          ],
    getState: () => ({
      instrument,
      view,
      mode: shared ? "gemeinsam im Videoanruf" : "allein",
      availableInstruments: MUSIC_INSTRUMENTS.map(({ id, label }) => ({
        id,
        label,
      })),
    }),
    getNavigation: () => ({
      kind: "item",
      current: view === "selection" ? selectedInstrumentIndex + 1 : null,
      total: view === "selection" ? MUSIC_INSTRUMENTS.length : null,
      currentLabel:
        view === "selection"
          ? MUSIC_INSTRUMENTS[selectedInstrumentIndex].label
          : null,
      previousLabel:
        view === "selection"
          ? MUSIC_INSTRUMENTS[selectedInstrumentIndex - 1]?.label || null
          : null,
      nextLabel:
        view === "selection"
          ? MUSIC_INSTRUMENTS[selectedInstrumentIndex + 1]?.label || null
          : null,
      hasPrevious: view === "selection" && selectedInstrumentIndex > 0,
      hasNext:
        view === "selection" &&
        selectedInstrumentIndex < MUSIC_INSTRUMENTS.length - 1,
    }),
  });

  return (
    <>
      <ReturnButton
        onReturn={view === "player" ? onOpenSelection : onReturn}
        ariaLabel={
          view === "player"
            ? "Zurück zur Instrumentauswahl"
            : "Zurück zum Hauptmenü"
        }
      />
      <main
        ref={appRef}
        className={`${styles.app} ${view === "player" ? styles.player : ""}`}
      >
        {view === "selection" ? (
          <ChoicePanel title="Instrument auswählen"
            hint={shared && <p className={styles.live}>Gemeinsam mit {callState.contact?.name}</p>}>
            <SelectableGrid ariaLabel="Instrumente" className={styles.instrumentGrid}>
              {MUSIC_INSTRUMENTS.map((candidate, index) => (
                <SelectableCard
                  key={candidate.id}
                  ref={(element) => {
                    instrumentRefs.current[index] = element;
                  }}
                  title={candidate.label}
                  description={candidate.description}
                  media={
                    <span className={styles.instrumentIllustrationFrame}>
                      <img
                        className={styles.instrumentIllustration}
                        src={candidate.image}
                        alt=""
                        aria-hidden="true"
                        loading="eager"
                      />
                    </span>
                  }
                  selected={candidate.id === instrument}
                  onFocus={() => setInstrument(candidate.id)}
                  onClick={() => openInstrument(candidate.id)}
                />
              ))}
            </SelectableGrid>
          </ChoicePanel>
        ) : (
          <MusicInstrument
            instrument={instrument}
            remoteMessage={shared ? musicMessage : null}
            peerLabel={callState.contact?.name || "Die andere Person"}
            volume={(effectiveVolumePercent / 100) * 0.72}
            onNote={(nextInstrument, note) => {
              if (shared) {
                sendMusicMessage({
                  type: "music-session.note",
                  instrument: nextInstrument,
                  note,
                });
              }
            }}
          />
        )}
      </main>
      {view === "selection" && (
        <ChoiceNavigation label="Instrument auswählen" title={MUSIC_INSTRUMENTS[selectedInstrumentIndex].label}
          index={selectedInstrumentIndex} count={MUSIC_INSTRUMENTS.length}
          onMove={selectInstrumentAt} onSelect={openSelectedInstrument} />
      )}
    </>
  );
}
