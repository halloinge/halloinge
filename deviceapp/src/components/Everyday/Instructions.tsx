import { useEffect, useMemo, useState } from "react";
import { IconVolume, IconPlayerStopFilled } from "@tabler/icons-react";
import {
  AccessibleButton,
  AppIcon,
  ChoiceNavigation,
  ChoicePanel,
  ReturnButton,
  SelectableCard,
  SelectableGrid,
  StandardFlow,
  useReadingPages,
} from "@/components/DeviceUI";
import { useDeviceControl, useRegisterActiveAppControls } from "@/components/DeviceControl";
import { useVideoCall } from "@/components/VideoCall";
import { useGlobal } from "@/components/Wrapper/GlobalProvider";
import { DocumentSpeaker, type DocumentSpeechState } from "@/components/DocumentCamera/DocumentSpeaker";
import { getDeviceCredential } from "@/lib/devicePairing";
import { loadDevicePhotos } from "@/components/MainMenu/devicePhotos";
import { useGetInstructionsQuery } from "@/store/everydayApi";
import type { AppScreenProps } from "@/apps/module";
import { recipes, type IllustratedEntry } from "./recipes";
import Ingredients from "./Ingredients";
import { useRecipeTip } from "./useRecipeTip";
import { State } from "./Shared";
import { useNow } from "./time";
import { notificationBusy, useReminders } from "./useReminders";
import styles from "./everyday.module.scss";

function Picture({ id, fallback }: { id?: string; fallback: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const credential = getDeviceCredential();
    if (!id || !credential) return;
    const controller = new AbortController();
    let source = "";
    loadDevicePhotos(credential, controller.signal, [id])
      .then(([photo]) => {
        if (!photo) return;
        if (controller.signal.aborted || !photo.contentType.startsWith("image/")) URL.revokeObjectURL(photo.src);
        else {
          source = photo.src;
          setUrl(source);
        }
      })
      .catch(() => {
        /* Keep the step readable if the picture is unavailable. */
      });
    return () => {
      controller.abort();
      if (source) URL.revokeObjectURL(source);
    };
  }, [id]);
  return <img alt="" src={url || fallback} />;
}

function illustration(entry: IllustratedEntry, kitchen: boolean) {
  return entry.image
    ? "/everyday/" + entry.image + ".svg"
    : "/menu-icons/familiar-v1/" + (kitchen ? "kitchen" : "instructions") + ".png";
}

function Timer({ minutes, title }: { minutes?: number; title: string }) {
  const { items, scope, update } = useReminders();
  const now = useNow(1000);
  const timer = items.find((item) => item.key === "timer");
  if (!timer && !minutes) return null;
  const seconds = Math.max(0, Math.ceil(((timer?.at ?? now) - now) / 1000));
  const start = () => {
    const at = Date.now() + (minutes ?? 0) * 60000;
    update("timer", { at, expires: at + 3600000, title: "Die Küchenzeit für „" + title + "“ ist um." });
  };
  return (
    <AccessibleButton
      className={styles.button}
      intent={timer ? "neutral" : "primary"}
      disabled={!scope}
      onClick={timer ? () => update("timer") : start}
    >
      {timer
        ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " · Timer stoppen"
        : minutes + " Min. starten"}
    </AccessibleButton>
  );
}

function Steps({ entry, kitchen, back }: { entry: IllustratedEntry; kitchen: boolean; back: () => void }) {
  const [index, setIndex] = useState(0);
  const step = entry.steps[index];
  const [shopping, setShopping] = useState(false);
  const ingredients = [...new Set(entry.ingredients ?? [])];
  const pages = useReadingPages<HTMLDivElement>(index + ":" + shopping);
  const [state, setState] = useState<DocumentSpeechState>("idle");
  const speaker = useMemo(() => new DocumentSpeaker(setState, () => undefined), []);
  const { playbackVolumePercent, stopRadio } = useDeviceControl();
  const { callState } = useVideoCall();
  const { voiceChatController, globalInfo } = useGlobal();
  const busy = shopping ||
    voiceChatController.isRecording ||
    voiceChatController.isConnecting ||
    voiceChatController.isAssistantTurnActive ||
    !["idle", "ended", "error"].includes(callState.phase) ||
    notificationBusy(globalInfo);
  const tip = useRecipeTip(step.audioId, busy, playbackVolumePercent, index);
  const speaking = state === "playing" || state === "loading";
  useEffect(() => speaker.setVolume(playbackVolumePercent), [speaker, playbackVolumePercent]);
  useEffect(() => {
    if (busy) speaker.stop();
    return () => speaker.stop();
  }, [speaker, busy, index]);

  const read = () => {
    if (speaking) speaker.stop();
    else if (!busy) {
      tip.stop();
      stopRadio();
      void speaker.speak([step.text], 0);
    }
  };
  const playTip = () => {
    if (tip.status === "active") tip.stop();
    else if (!busy) {
      speaker.stop();
      stopRadio();
      void tip.play();
    }
  };
  const last = index === entry.steps.length - 1;
  const previous = pages.previous || (index > 0 ? () => setIndex(index - 1) : undefined);
  const next = pages.next || (!last ? () => setIndex(index + 1) : undefined);
  useRegisterActiveAppControls({
    id: kitchen ? "kitchen" : "instructions",
    label: entry.title,
    actions: [
      { id: "read_step", description: "Liest den angezeigten Schritt vor.", endAssistantSession: true,
        execute: () => { read(); return { message: "Vorlesen ausgewählt." }; } },
      ...(step.audioId ? [{ id: "play_family_tip", description: "Spielt den gesprochenen Tipp der Familie ab.",
        endAssistantSession: true, execute: () => { playTip(); return { message: "Tipp ausgewählt." }; } }] : []),
      ...(ingredients.length ? [{ id: "show_ingredients", description: "Zeigt die Zutaten des Rezepts.",
        execute: () => { setShopping(true); return { message: "Zutaten geöffnet." }; } }] : []),
    ],
    back: () => {
      back();
      return { message: "Die Auswahl ist geöffnet." };
    },
    previous:
      previous &&
      (() => {
        previous();
        return { message: "Die vorige Seite ist geöffnet." };
      }),
    next:
      next &&
      (() => {
        next();
        return { message: "Die nächste Seite ist geöffnet." };
      }),
    getNavigation: () => ({
      kind: "step",
      current: index + 1,
      total: entry.steps.length,
      currentLabel: entry.title,
      previousLabel: "Zurück",
      nextLabel: "Weiter",
      hasPrevious: !!previous,
      hasNext: !!next,
      pageCurrent: pages.page,
      pageTotal: pages.total,
      hasNextPage: !!pages.next,
      hasPreviousPage: !!pages.previous,
    }),
  }, !shopping);
  if (shopping) return <Ingredients ingredients={ingredients} back={() => setShopping(false)} />;
  return (
    <StandardFlow
      onReturn={back}
      returnAriaLabel="Zurück zur Auswahl"
      description={entry.title}
      navigationLabel="Schritte"
      controllerEnabled={false}
      atStart={!previous}
      atEnd={!next}
      onPrevious={() => previous?.()}
      onNext={() => next?.()}
      position={
        `Schritt ${index + 1} von ${entry.steps.length}` +
        (pages.total > 1 ? ` · Teil ${pages.page} von ${pages.total}` : "")
      }
      actions={
        <div className={styles.tools}>
          {ingredients.length > 0 && (
            <AccessibleButton className={styles.button} onClick={() => setShopping(true)}>Zutaten</AccessibleButton>
          )}
          {kitchen && <Timer minutes={step.minutes} title={entry.title} />}
          <AccessibleButton
            className={styles.button}
            disabled={busy}
            onClick={read}
            icon={<AppIcon icon={speaking ? IconPlayerStopFilled : IconVolume} />}
          >
            {state === "loading" ? "Lädt · Stoppen" : speaking ? "Stoppen" : "Vorlesen"}
          </AccessibleButton>
        </div>
      }
    >
      <div className={styles.detail}>
        <Picture key={step.photoId ?? index} id={step.photoId} fallback={illustration(entry, kitchen)} />
        <div ref={pages.ref} className={styles.step} aria-live="polite">
          <p>{step.text}</p>
          {step.audioId && (
            <AccessibleButton className={styles.button} disabled={busy} onClick={playTip}>
              {tip.status === "active" ? "Tipp stoppen" : "Familientipp anhören"}
            </AccessibleButton>
          )}
          {tip.status === "error" && <small role="alert">Der Tipp ist gerade nicht verfügbar.</small>}
          {state === "error" && (
            <small role="alert">Vorlesen ist gerade nicht möglich. Bitte erneut versuchen.</small>
          )}
          {last && (
            <AccessibleButton intent="confirm" className={styles.button} onClick={back}>
              Fertig
            </AccessibleButton>
          )}
        </div>
      </div>
    </StandardFlow>
  );
}

export default function Instructions({ view, onReturn }: AppScreenProps) {
  const kitchen = view === "kitchen";
  const id = kitchen ? "kitchen" : "instructions";
  const query = useGetInstructionsQuery(id);
  const entries: IllustratedEntry[] = [...(query.currentData?.entries ?? []), ...(kitchen ? recipes : [])];
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<IllustratedEntry>();
  const focus = Math.max(0, Math.min(index, entries.length - 1));
  const title = kitchen ? "Rezept auswählen" : "Anleitung auswählen";
  function open(i: number) {
    setIndex(i);
    setSelected(entries[i]);
  }
  useRegisterActiveAppControls(
    {
      id,
      label: title,
      previous:
        focus > 0
          ? () => {
              setIndex(focus - 1);
              return { message: "Vorige Auswahl." };
            }
          : undefined,
      next:
        focus < entries.length - 1
          ? () => {
              setIndex(focus + 1);
              return { message: "Nächste Auswahl." };
            }
          : undefined,
      getNavigation: () => ({
        kind: "item",
        current: focus + 1,
        total: entries.length,
        currentLabel: entries[focus]?.title,
        previousLabel: null,
        nextLabel: null,
        hasPrevious: focus > 0,
        hasNext: focus < entries.length - 1,
      }),
    },
    !selected && !!entries.length && !query.isLoading,
  );

  if (selected) return <Steps entry={selected} kitchen={kitchen} back={() => setSelected(undefined)} />;
  if (query.isLoading || !entries.length)
    return (
      <State
        query={query}
        onReturn={onReturn}
        empty="Noch keine Anleitungen vorhanden."
        hint="Sie lassen sich in der Companion App mit Fotos und Text anlegen."
      />
    );
  return (
    <>
      <ReturnButton onReturn={onReturn} />
      <ChoicePanel title={title} hint={query.isError && "Eigene Rezepte konnten nicht geladen werden."}>
        <SelectableGrid ariaLabel={title}>
          {entries.map((entry, i) => (
            <SelectableCard
              key={i}
              title={entry.title}
              description={entry.steps.length + (entry.steps.length === 1 ? " Schritt" : " Schritte")}
              selected={i === focus}
              onClick={() => open(i)}
              mediaFit="contain"
              media={
                <Picture
                  key={entry.steps[0].photoId}
                  id={entry.steps[0].photoId}
                  fallback={illustration(entry, kitchen)}
                />
              }
            />
          ))}
        </SelectableGrid>
      </ChoicePanel>
      <ChoiceNavigation
        label={title}
        title={entries[focus].title}
        index={focus}
        count={entries.length}
        onMove={setIndex}
        onSelect={() => open(focus)}
      />
    </>
  );
}
