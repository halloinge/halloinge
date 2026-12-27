import { Pressable } from "ui";
import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconBell, IconMetronome, IconPiano, IconVolume } from "@tabler/icons-react";
import { MusicSynth } from "./musicAudio";
import sessionStyles from "./styles.module.scss";
import type {
  MusicInstrumentId,
  MusicNoteId,
  MusicSessionMessage,
} from "./musicProtocol";
import styles from "./musicInstrument.module.scss";

const INSTRUMENTS = [
  { id: "piano", label: "Klavier", icon: IconPiano },
  { id: "glockenspiel", label: "Glockenspiel", icon: IconBell },
  { id: "drums", label: "Trommeln", icon: IconMetronome },
] as const;

function musicInstrumentLabel(id: MusicInstrumentId) {
  return INSTRUMENTS.find((candidate) => candidate.id === id)?.label || id;
}

type TonalKey = {
  id: MusicNoteId;
  label: string;
  spokenLabel: string;
  kind: "white" | "black";
  high?: boolean;
};

const PIANO_KEYS: ReadonlyArray<TonalKey> = [
  { id: "c4", label: "C", spokenLabel: "C", kind: "white" },
  { id: "cSharp4", label: "", spokenLabel: "Cis", kind: "black" },
  { id: "d4", label: "D", spokenLabel: "D", kind: "white" },
  { id: "dSharp4", label: "", spokenLabel: "Dis", kind: "black" },
  { id: "e4", label: "E", spokenLabel: "E", kind: "white" },
  { id: "f4", label: "F", spokenLabel: "F", kind: "white" },
  { id: "fSharp4", label: "", spokenLabel: "Fis", kind: "black" },
  { id: "g4", label: "G", spokenLabel: "G", kind: "white" },
  { id: "gSharp4", label: "", spokenLabel: "Gis", kind: "black" },
  { id: "a4", label: "A", spokenLabel: "A", kind: "white" },
  { id: "aSharp4", label: "", spokenLabel: "Ais", kind: "black" },
  { id: "b4", label: "H", spokenLabel: "H", kind: "white" },
  { id: "c5", label: "C", spokenLabel: "hohes C", kind: "white", high: true },
];

const GLOCKENSPIEL_BARS = PIANO_KEYS.filter((key) => key.kind === "white");

const DRUMS: ReadonlyArray<{
  id: MusicNoteId;
  label: string;
  kind: "bass" | "snare" | "hihat" | "tom" | "floorTom" | "cymbal";
}> = [
  { id: "c4", label: "Bassdrum", kind: "bass" },
  { id: "d4", label: "Snare", kind: "snare" },
  { id: "e4", label: "Hi-Hat", kind: "hihat" },
  { id: "g4", label: "Tom", kind: "tom" },
  { id: "a4", label: "Standtom", kind: "floorTom" },
  { id: "c5", label: "Becken", kind: "cymbal" },
];

function noteLabel(instrument: MusicInstrumentId, note: MusicNoteId) {
  if (instrument === "drums") {
    return DRUMS.find((drum) => drum.id === note)?.label || note;
  }
  return PIANO_KEYS.find((key) => key.id === note)?.spokenLabel || note;
}

type PlayableButtonProps = {
  instrument: MusicInstrumentId;
  note: MusicNoteId;
  label: string;
  className: string;
  remoteNote: MusicNoteId | null;
  onPlay: (note: MusicNoteId) => void;
  children: ReactNode;
};

function PlayableButton({
  instrument,
  note,
  label,
  className,
  remoteNote,
  onPlay,
  children,
}: PlayableButtonProps) {
  return (
    <Pressable
      type="button"
      className={`${styles.playable} ${className} ${
        remoteNote === note ? styles.playableRemote : ""
      }`}
      data-note={note}
      onPointerDown={(event) => {
        event.preventDefault();
        onPlay(note);
      }}
      onClick={(event) => {
        if (event.detail === 0) onPlay(note);
      }}
      aria-label={`${musicInstrumentLabel(instrument)}: ${label}`}
    >
      {children}
    </Pressable>
  );
}

function Piano({
  remoteNote,
  onPlay,
}: {
  remoteNote: MusicNoteId | null;
  onPlay: (note: MusicNoteId) => void;
}) {
  return (
    <div className={styles.pianoCase}>
      <div className={styles.pianoPanel} aria-hidden="true">
        <span>PIANO</span>
      </div>
      <div className={styles.pianoKeyboard} role="group" aria-label="Klaviertasten">
        {PIANO_KEYS.map((key) => (
          <PlayableButton
            key={key.id}
            instrument="piano"
            note={key.id}
            label={key.spokenLabel}
            className={key.kind === "white" ? styles.pianoWhiteKey : styles.pianoBlackKey}
            remoteNote={remoteNote}
            onPlay={onPlay}
          >
            {key.label ? (
              <span>
                {key.label}
                {key.high ? <small>hoch</small> : null}
              </span>
            ) : null}
          </PlayableButton>
        ))}
      </div>
    </div>
  );
}

function Glockenspiel({
  remoteNote,
  onPlay,
}: {
  remoteNote: MusicNoteId | null;
  onPlay: (note: MusicNoteId) => void;
}) {
  return (
    <div className={styles.glockenspielFrame}>
      <span className={styles.glockenspielRail} aria-hidden="true" />
      <div
        className={styles.glockenspielBars}
        role="group"
        aria-label="Metallstäbe des Glockenspiels"
      >
        {GLOCKENSPIEL_BARS.map((bar) => (
          <PlayableButton
            key={bar.id}
            instrument="glockenspiel"
            note={bar.id}
            label={bar.spokenLabel}
            className={styles.glockenspielBar}
            remoteNote={remoteNote}
            onPlay={onPlay}
          >
            <span className={styles.barPin} aria-hidden="true" />
            <strong>{bar.label}</strong>
            <span className={styles.barPin} aria-hidden="true" />
          </PlayableButton>
        ))}
      </div>
      <span className={styles.glockenspielRail} aria-hidden="true" />
    </div>
  );
}

function DrumKit({
  remoteNote,
  onPlay,
}: {
  remoteNote: MusicNoteId | null;
  onPlay: (note: MusicNoteId) => void;
}) {
  return (
    <div className={styles.drumStage} role="group" aria-label="Schlagzeug">
      <span className={styles.drumStandLeft} aria-hidden="true" />
      <span className={styles.drumStandRight} aria-hidden="true" />
      {DRUMS.map((drum) => (
        <PlayableButton
          key={drum.id}
          instrument="drums"
          note={drum.id}
          label={drum.label}
          className={`${styles.drumElement} ${styles[drum.kind]}`}
          remoteNote={remoteNote}
          onPlay={onPlay}
        >
          {drum.kind === "hihat" || drum.kind === "cymbal" ? (
            <span className={styles.cymbalTop}>
              <span className={styles.cymbalBell} aria-hidden="true" />
              <strong>{drum.label}</strong>
            </span>
          ) : (
            <>
              <span className={styles.drumHead}>
                <strong>{drum.label}</strong>
              </span>
              <span className={styles.drumShell} aria-hidden="true" />
            </>
          )}
        </PlayableButton>
      ))}
    </div>
  );
}

type MusicInstrumentProps = {
  remoteMessage?: MusicSessionMessage | null;
  peerLabel?: string;
  volume?: number;
  outputDeviceId?: string;
  onNote?: (instrument: MusicInstrumentId, note: MusicNoteId) => void;
};

export default function MusicInstrument({
  remoteMessage = null,
  peerLabel = "Die andere Person",
  volume = 0.55,
  outputDeviceId = "",
  onNote,
}: MusicInstrumentProps) {
  const [instrument, setInstrument] = useState<MusicInstrumentId>("piano");
  const synthRef = useRef<MusicSynth | null>(null);
  const handledRemoteMessageRef = useRef<MusicSessionMessage | null>(null);
  const [remoteNote, setRemoteNote] = useState<MusicNoteId | null>(null);
  const [remoteStatus, setRemoteStatus] = useState("");
  const [audioBlocked, setAudioBlocked] = useState(false);

  if (!synthRef.current) synthRef.current = new MusicSynth();

  useEffect(() => {
    const synth = synthRef.current;
    synth?.setVolume(volume);
    synth?.setSinkId(outputDeviceId);
  }, [outputDeviceId, volume]);

  useEffect(
    () => () => {
      synthRef.current?.destroy();
      synthRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (
      remoteMessage?.type !== "music-session.note" ||
      handledRemoteMessageRef.current === remoteMessage
    ) {
      return;
    }
    handledRemoteMessageRef.current = remoteMessage;
    setRemoteNote(remoteMessage.instrument === instrument ? remoteMessage.note : null);
    setRemoteStatus(
      `${peerLabel} spielt ${musicInstrumentLabel(remoteMessage.instrument)}: ${noteLabel(
        remoteMessage.instrument,
        remoteMessage.note,
      )}`,
    );
    const timer = window.setTimeout(() => setRemoteNote(null), 260);
    void synthRef.current
      ?.play(remoteMessage.instrument, remoteMessage.note)
      .then((played) => setAudioBlocked(!played));
    return () => window.clearTimeout(timer);
  }, [instrument, peerLabel, remoteMessage]);

  const play = (note: MusicNoteId) => {
    setAudioBlocked(false);
    void synthRef.current
      ?.play(instrument, note)
      .then((played) => setAudioBlocked(!played));
    onNote?.(instrument, note);
  };

  const enableAudio = () => {
    void synthRef.current
      ?.play(instrument, "c4")
      .then((played) => setAudioBlocked(!played));
  };

  return (
    <section
      className={styles.instrument}
      aria-label={`${musicInstrumentLabel(instrument)} spielen`}
    >
      <div className={sessionStyles.instrumentPicker} aria-label="Instrument auswählen">
        {INSTRUMENTS.map((candidate) => (
          <Pressable
            key={candidate.id}
            type="button"
            className={`${sessionStyles.instrumentButton} ${
              candidate.id === instrument ? sessionStyles.instrumentButtonActive : ""
            }`}
            onClick={() => setInstrument(candidate.id)}
            aria-pressed={candidate.id === instrument}
          >
            <AppIcon icon={candidate.icon} />
            <span>{candidate.label}</span>
          </Pressable>
        ))}
      </div>

      {audioBlocked ? (
        <Pressable
          type="button"
          className={styles.audioButton}
          onClick={enableAudio}
        >
          <AppIcon icon={IconVolume} /> Ton einschalten
        </Pressable>
      ) : null}

      <div className={styles.instrumentSurface}>
        {instrument === "piano" ? (
          <Piano remoteNote={remoteNote} onPlay={play} />
        ) : instrument === "glockenspiel" ? (
          <Glockenspiel remoteNote={remoteNote} onPlay={play} />
        ) : (
          <DrumKit remoteNote={remoteNote} onPlay={play} />
        )}
      </div>

      <p className={styles.remoteStatus} aria-live="polite">
        {remoteStatus}
      </p>
    </section>
  );
}
