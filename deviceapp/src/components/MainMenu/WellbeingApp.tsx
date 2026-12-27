import { isDefaultWellbeingText } from "@/lib/wellbeingContent";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconArmchair,
  IconBook,
  IconCamera,
  IconCheck,
  IconClock,
  IconPlayerPlayFilled,
  IconPuzzle,
  IconRotateClockwise,
  IconShieldHeart,
  IconWalk,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import {
  AccessibleButton,
  ActionGroup,
  ContentNavigation,
  ReturnButton,
  TaskStepper,
} from "@/components/DeviceUI";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import {
  activationEntriesFromSnapshot,
  biographyEntriesFromSnapshot,
  movementEntriesFromSnapshot,
} from "@/lib/wellbeingContent";
import type {
  DeviceActivationEntry,
  DeviceBiographyEntry,
  DeviceMovementEntry,
} from "@/lib/devicePairing";
import { useRegisterActiveAppControls } from "../DeviceControl";
import styles from "./wellbeingApp.module.scss";

export type WellbeingAppKind = "activation" | "movement" | "biography";
type WellbeingEntry =
  | DeviceActivationEntry
  | DeviceMovementEntry
  | DeviceBiographyEntry;
type SessionPhase = "browse" | "active" | "complete";

const CONFIG = {
  activation: {
    title: "Aktivierung",
    header: null,
    startLabel: "Impuls starten",
    stepLabel: "Schritt",
    completeTitle: "Schön, dass du mitgemacht hast!",
    icon: IconPuzzle,
  },
  movement: {
    title: "Bewegung",
    header: {
      eyebrow: "Sanft in Bewegung",
      intro: "Bewege dich in deinem Tempo und mache jederzeit eine Pause.",
    },
    startLabel: "Übung starten",
    stepLabel: "Bewegung",
    completeTitle: "Gut gemacht!",
    icon: IconWalk,
  },
  biography: {
    title: "Biografiearbeit",
    header: null,
    startLabel: "Gespräch beginnen",
    stepLabel: "Gesprächsfrage",
    completeTitle: "Danke fürs Erzählen!",
    icon: IconBook,
  },
} as const;

const ACTIVATION_LABELS: Record<DeviceActivationEntry["category"], string> = {
  thinking: "Denken",
  perception: "Wahrnehmung",
  creative: "Kreativität",
  everyday: "Alltag",
};

const BIOGRAPHY_LABELS: Record<DeviceBiographyEntry["theme"], string> = {
  childhood: "Kindheit",
  family: "Familie",
  work: "Arbeit und Beruf",
  places: "Orte und Heimat",
  music: "Musik",
  traditions: "Feste und Traditionen",
  other: "Persönliches Thema",
};

function promptsForEntry(entry: WellbeingEntry, kind: WellbeingAppKind): string[] {
  if (kind === "biography") {
    const biography = entry as DeviceBiographyEntry;
    return [biography.prompt, ...biography.followUpPrompts];
  }
  return [entry.prompt, ...(entry as DeviceActivationEntry | DeviceMovementEntry).instructions];
}

function entryTag(entry: WellbeingEntry, kind: WellbeingAppKind): string {
  if (kind === "activation") {
    return ACTIVATION_LABELS[(entry as DeviceActivationEntry).category];
  }
  if (kind === "movement") {
    const movement = entry as DeviceMovementEntry;
    return movement.seated ? "Im Sitzen" : "Im Sitzen oder Stehen";
  }
  return BIOGRAPHY_LABELS[(entry as DeviceBiographyEntry).theme];
}

type WellbeingAppProps = {
  onReturn: () => void;
  kind: WellbeingAppKind;
  onOpenCameraCoach?: () => void;
};

export default function WellbeingApp({
  kind,
  onReturn,
  onOpenCameraCoach,
}: WellbeingAppProps) {
  const t = useDeviceText();
  const config = CONFIG[kind];
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const entries = useMemo<WellbeingEntry[]>(() => {
    if (kind === "activation") {
      return activationEntriesFromSnapshot(deviceSettings?.activation?.entries);
    }
    if (kind === "movement") {
      return movementEntriesFromSnapshot(deviceSettings?.movement?.entries);
    }
    return biographyEntriesFromSnapshot(deviceSettings?.biography?.entries);
  }, [deviceSettings, kind]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedIndexRef = useRef(0);
  const [phase, setPhase] = useState<SessionPhase>("browse");
  const phaseRef = useRef<SessionPhase>("browse");
  const [stepIndex, setStepIndex] = useState(0);
  const stepIndexRef = useRef(0);
  const entry = entries[selectedIndex] || entries[0];
  const entryText = (text: string) => isDefaultWellbeingText(entry.id, text) ? t(text) : text;
  const prompts = useMemo(
    () => (entry ? promptsForEntry(entry, kind) : []),
    [entry, kind],
  );

  useEffect(() => {
    if (selectedIndex < entries.length) return;
    selectedIndexRef.current = 0;
    setSelectedIndex(0);
    phaseRef.current = "browse";
    setPhase("browse");
    stepIndexRef.current = 0;
    setStepIndex(0);
  }, [entries.length, selectedIndex]);

  const stateFor = useCallback(
    (index = selectedIndexRef.current) => {
      const selected = entries[index];
      const selectedPrompts = selected ? promptsForEntry(selected, kind) : [];
      return {
        application: config.title,
        phase: phaseRef.current,
        itemNumber: selected ? index + 1 : 0,
        itemCount: entries.length,
        title: selected?.title || null,
        prompt:
          selectedPrompts[Math.min(stepIndexRef.current, selectedPrompts.length - 1)] ||
          null,
        stepNumber: selectedPrompts.length ? stepIndexRef.current + 1 : 0,
        stepCount: selectedPrompts.length,
      };
    },
    [config.title, entries, kind],
  );

  const selectEntry = useCallback(
    (nextIndex: number) => {
      const bounded = Math.max(0, Math.min(entries.length - 1, nextIndex));
      selectedIndexRef.current = bounded;
      setSelectedIndex(bounded);
      phaseRef.current = "browse";
      setPhase("browse");
      stepIndexRef.current = 0;
      setStepIndex(0);
      return stateFor(bounded);
    },
    [entries.length, stateFor],
  );

  const startSession = useCallback(() => {
    phaseRef.current = "active";
    setPhase("active");
    stepIndexRef.current = 0;
    setStepIndex(0);
    return {
      message: `„${entries[selectedIndexRef.current]?.title}“ wurde gestartet.`,
      state: stateFor(),
    };
  }, [entries, stateFor]);

  const finishSession = useCallback(() => {
    phaseRef.current = "complete";
    setPhase("complete");
    return {
      message: `${config.title} ist abgeschlossen.`,
      state: stateFor(),
    };
  }, [config.title, stateFor]);

  const showPrevious = useCallback(() => {
    if (phaseRef.current === "active") {
      const nextStep = Math.max(0, stepIndexRef.current - 1);
      stepIndexRef.current = nextStep;
      setStepIndex(nextStep);
      return { message: "Der vorherige Schritt wird angezeigt.", state: stateFor() };
    }
    const previous = selectedIndexRef.current;
    const next = Math.max(0, previous - 1);
    const state = selectEntry(next);
    return {
      message:
        next === previous
          ? "Der erste Inhalt wird bereits angezeigt."
          : `„${entries[next].title}“ wird jetzt angezeigt.`,
      state,
    };
  }, [entries, selectEntry, stateFor]);

  const showNext = useCallback(() => {
    if (phaseRef.current === "active") {
      const currentPrompts = promptsForEntry(entries[selectedIndexRef.current], kind);
      if (stepIndexRef.current >= currentPrompts.length - 1) {
        return finishSession();
      }
      const nextStep = stepIndexRef.current + 1;
      stepIndexRef.current = nextStep;
      setStepIndex(nextStep);
      return { message: "Der nächste Schritt wird angezeigt.", state: stateFor() };
    }
    const previous = selectedIndexRef.current;
    const next = Math.min(entries.length - 1, previous + 1);
    const state = selectEntry(next);
    return {
      message:
        next === previous
          ? "Der letzte Inhalt wird bereits angezeigt."
          : `„${entries[next].title}“ wird jetzt angezeigt.`,
      state,
    };
  }, [entries, finishSession, kind, selectEntry, stateFor]);

  const showItem = useCallback(
    ({ number }: Record<string, unknown>) => {
      const nextIndex = Number(number) - 1;
      if (!Number.isInteger(nextIndex) || nextIndex < 0 || nextIndex >= entries.length) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: `Nenne bitte eine Nummer zwischen 1 und ${entries.length}.`,
          },
        };
      }
      return {
        message: `„${entries[nextIndex].title}“ wird jetzt angezeigt.`,
        state: selectEntry(nextIndex),
      };
    },
    [entries, selectEntry],
  );

  useRegisterActiveAppControls({
    id: kind,
    label: config.title,
    back: phase !== "browse" ? () => {
      selectEntry(selectedIndex);
      return { message: "Die Auswahl wird angezeigt." };
    } : undefined,
    next: showNext,
    previous: showPrevious,
    actions: [
      {
        id: "start",
        description: "Startet den aktuell angezeigten Inhalt.",
        execute: startSession,
      },
      {
        id: "finish",
        description: "Beendet den aktuell laufenden Inhalt.",
        execute: finishSession,
      },
      {
        id: "show_item",
        description: "Zeigt einen Inhalt anhand seiner sichtbaren Nummer.",
        parameters: {
          type: "object",
          properties: { number: { type: "integer", minimum: 1 } },
          required: ["number"],
          additionalProperties: false,
        },
        parseArguments: (args) => ({ number: Number(args.number) }),
        execute: showItem,
      },
    ],
    getState: stateFor,
  });

  if (!entry) {
    return (
      <section className={styles.empty}>
        <ReturnButton onReturn={onReturn} />
        <AppIcon icon={config.icon} />
        <h1>{config.title}</h1>
        <p>Im Companion sind noch keine Inhalte hinterlegt.</p>
      </section>
    );
  }

  const movement = kind === "movement" ? (entry as DeviceMovementEntry) : null;

  return (
    <section className={styles.app} data-kind={kind}>
      <ReturnButton
        onReturn={phase === "browse" ? onReturn : () => selectEntry(selectedIndex)}
        ariaLabel={phase === "browse" ? "Zurück zum Hauptmenü" : "Zurück zur Auswahl"}
      />
      {config.header ? (
        <header className={styles.header}>
          <span className={styles.headerIcon}>
            <AppIcon icon={config.icon} />
          </span>
          <div>
            <span>{config.header.eyebrow}</span>
            <h1>{config.title}</h1>
            <p>{t(config.header.intro)}</p>
          </div>
          {kind === "movement" && onOpenCameraCoach ? (
            <AccessibleButton
              type="button"
              className={styles.cameraCoachButton}
              onClick={onOpenCameraCoach}
              icon={<AppIcon icon={IconCamera} />}
            >
              Kamera-Coach
            </AccessibleButton>
          ) : null}
        </header>
      ) : null}

      {phase === "browse" ? (
        <main className={styles.browse}>
          <article className={styles.card}>
            <div className={styles.badges}>
              <span>{entryTag(entry, kind)}</span>
              <span><AppIcon icon={IconClock} /> ca. {entry.durationMinutes} Min.</span>
              {movement?.seated ? (
                <span><AppIcon icon={IconArmchair} /> Im Sitzen</span>
              ) : null}
            </div>
            <h2>{entry.title}</h2>
            <p>{entryText(entry.prompt)}</p>
            {movement ? (
              <aside className={styles.safety}>
                <AppIcon icon={IconShieldHeart} />
                <span>{entryText(movement.safetyNote)}</span>
              </aside>
            ) : null}
            <AccessibleButton
              type="button"
              intent="primary"
              onClick={() => void startSession()}
              role="enter"
              icon={<AppIcon icon={IconPlayerPlayFilled} />}
            >
              {config.startLabel}
            </AccessibleButton>
          </article>
        </main>
      ) : phase === "active" ? (
        <main className={styles.session}>
          <div className={styles.progress}>
            <span>{entry.title}</span>
          </div>
          {movement ? (
            <aside className={styles.safety}>
              <AppIcon icon={IconShieldHeart} />
              <span>{entryText(movement.safetyNote)} Bei Schmerzen, Atemnot oder Schwindel bitte sofort aufhören.</span>
            </aside>
          ) : null}
          <article className={styles.prompt}>
            <AppIcon icon={config.icon} />
            <p>{entryText(prompts[stepIndex])}</p>
          </article>
          <TaskStepper
            ariaLabel={`${config.title}: Schritte`}
            currentStep={stepIndex}
            totalSteps={prompts.length}
            stepTitle={entry.title}
            onPrevious={() => void showPrevious()}
            onNext={() => void showNext()}
          />
        </main>
      ) : (
        <main className={styles.complete}>
          <span><AppIcon icon={IconCheck} /></span>
          <h2>{t(config.completeTitle)}</h2>
          <p>{t("Du kannst den Inhalt wiederholen oder eine weitere Idee auswählen.")}</p>
          <ActionGroup ariaLabel="Nächste Aktion">
            <AccessibleButton
              type="button"
              onClick={() => void startSession()}
              icon={<AppIcon icon={IconRotateClockwise} />}
            >
              Noch einmal
            </AccessibleButton>
            <AccessibleButton
              type="button"
              intent="primary"
              onClick={() => void selectEntry(Math.min(selectedIndex + 1, entries.length - 1))}
            >
              {selectedIndex + 1 < entries.length ? "Weitere Idee" : "Zur Auswahl"}
            </AccessibleButton>
          </ActionGroup>
        </main>
      )}

      {phase === "browse" ? (
        <ContentNavigation
          ariaLabel={`${config.title} auswählen`}
          onPrevious={() => void showPrevious()}
          onNext={() => void showNext()}
          previousDisabled={selectedIndex === 0}
          nextDisabled={selectedIndex >= entries.length - 1}
          statusTitle={entry.title}
          status={<span>{selectedIndex + 1} von {entries.length}</span>}
        />
      ) : null}
    </section>
  );
}
