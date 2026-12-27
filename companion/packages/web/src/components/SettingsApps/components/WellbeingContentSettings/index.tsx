import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconBook, IconPlus, IconPuzzle, IconTrash, IconWalk } from "@tabler/icons-react";
import {
  Actions,
  Callout,
  Button,
  Checkbox,
  InlineLoading,
  LoadError,
  Panel,
  Select,
  SettingsConflict,
  SettingsIntro,
  TextArea,
  TextInput,
} from "ui";
import { useForm } from "react-hook-form";
import { useLocation } from "react-router-dom";
import SettingsContentWrapper from "components/SettingsContent/SettingsContentWrapper";
import { appsApi } from "ducks/appsApi";
import styles from "../../styles.module.scss";

const MAX_ENTRIES = 16;
const MAX_STEPS = 8;

export type WellbeingContentKind = "activation" | "movement" | "biography";

type ContentDraft = {
  id: string;
  title: string;
  prompt: string;
  detailLines: string;
  durationMinutes: number;
  category: "thinking" | "perception" | "creative" | "everyday";
  intensity: "very_gentle" | "gentle";
  seated: boolean;
  safetyNote: string;
  theme:
    | "childhood"
    | "family"
    | "work"
    | "places"
    | "music"
    | "traditions"
    | "other";
};

const CONTENT_CONFIG = {
  activation: {
    title: "Aktivierung",
    singular: "Aktivierungsimpuls",
    intro:
      "Kurze Denk-, Wahrnehmungs- und Kreativimpulse strukturieren den Tag und laden zum Mitmachen ein.",
    lineLabel: "Schritte – eine Zeile pro Schritt",
    icon: IconPuzzle,
  },
  movement: {
    title: "Bewegung",
    singular: "Bewegungsübung",
    intro:
      "Sanfte, überschaubare Bewegungsfolgen können passend zu den Fähigkeiten der Person vorbereitet werden.",
    lineLabel: "Bewegungsschritte – eine Zeile pro Schritt",
    icon: IconWalk,
  },
  biography: {
    title: "Biografiearbeit",
    singular: "Gesprächsimpuls",
    intro:
      "Persönliche Themen und behutsame Folgefragen schaffen Anlässe zum Erinnern und Erzählen.",
    lineLabel: "Vertiefende Fragen – eine Zeile pro Frage",
    icon: IconBook,
  },
} as const;

function randomId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (token) => {
    const random = Math.floor(Math.random() * 16);
    return (token === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function newDraft(kind: WellbeingContentKind): ContentDraft {
  return {
    id: randomId(),
    title:
      kind === "activation"
        ? "Neuer Aktivierungsimpuls"
        : kind === "movement"
          ? "Neue Bewegungsübung"
          : "Neuer Gesprächsimpuls",
    prompt:
      kind === "activation"
        ? "Womit möchten Sie sich heute beschäftigen?"
        : kind === "movement"
          ? "Nehmen Sie sich einen Moment für eine sanfte Bewegung."
          : "An welche schöne Begebenheit erinnern Sie sich?",
    detailLines:
      kind === "biography"
        ? "Wer war dabei?\nWas ist Ihnen besonders in Erinnerung geblieben?"
        : "Beginnen Sie ganz in Ruhe.\nMachen Sie den nächsten Schritt ohne Eile.",
    durationMinutes: kind === "biography" ? 10 : 5,
    category: "thinking",
    intensity: "very_gentle",
    seated: true,
    safetyNote: "Nur so weit bewegen, wie es angenehm ist.",
    theme: "other",
  };
}

function draftFromEntry(
  entry: any,
  kind: WellbeingContentKind,
): ContentDraft | null {
  if (!entry || typeof entry !== "object" || typeof entry.id !== "string") {
    return null;
  }
  const lines =
    kind === "biography" ? entry.followUpPrompts : entry.instructions;
  return {
    ...newDraft(kind),
    id: entry.id,
    title: typeof entry.title === "string" ? entry.title : "",
    prompt: typeof entry.prompt === "string" ? entry.prompt : "",
    detailLines: Array.isArray(lines)
      ? lines.filter((line: unknown) => typeof line === "string").join("\n")
      : "",
    durationMinutes:
      typeof entry.durationMinutes === "number" ? entry.durationMinutes : 5,
    category: ["thinking", "perception", "creative", "everyday"].includes(
      entry.category,
    )
      ? entry.category
      : "thinking",
    intensity: entry.intensity === "gentle" ? "gentle" : "very_gentle",
    seated: entry.seated !== false,
    safetyNote:
      typeof entry.safetyNote === "string"
        ? entry.safetyNote
        : "Nur so weit bewegen, wie es angenehm ist.",
    theme: [
      "childhood",
      "family",
      "work",
      "places",
      "music",
      "traditions",
      "other",
    ].includes(entry.theme)
      ? entry.theme
      : "other",
  };
}

function draftsFromSettings(
  value: any,
  kind: WellbeingContentKind,
): ContentDraft[] {
  const entries = value?.[kind]?.entries;
  return Array.isArray(entries)
    ? entries
        .map((entry: unknown) => draftFromEntry(entry, kind))
        .filter((entry: ContentDraft | null): entry is ContentDraft =>
          Boolean(entry),
        )
    : [];
}

function signature(value: any, kind: WellbeingContentKind): string {
  return JSON.stringify(value?.[kind]?.entries || []);
}

function normalizedLines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export default function WellbeingContentSettings({
  kind,
  patient,
  organization,
}: {
  kind: WellbeingContentKind;
  patient: any;
  organization: string;
}) {
  const config = CONTENT_CONFIG[kind];
  const routeLocation = useLocation();
  const form = useForm<{ contentDirty: boolean }>({
    defaultValues: { contentDirty: false },
  });
  const settings = appsApi.useGetSingleAppsQuery(patient.id);
  const currentSettings = settings.currentData;
  const [updateApps, updateState] = appsApi.useUpdateSingleAppsMutation();
  const [entries, setEntries] = useState<ContentDraft[]>([]);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [hasRemoteChanges, setHasRemoteChanges] = useState(false);
  const dirtyRef = useRef(false);
  const loadedSignatureRef = useRef<string | null>(null);

  const loadCurrent = useCallback(() => {
    if (!currentSettings) return;
    const nextSignature = signature(currentSettings, kind);
    if (dirtyRef.current) {
      if (loadedSignatureRef.current !== nextSignature)
        setHasRemoteChanges(true);
      return;
    }
    loadedSignatureRef.current = nextSignature;
    const nextEntries = draftsFromSettings(currentSettings, kind);
    setEntries(nextEntries.length ? nextEntries : [newDraft(kind)]);
    form.reset({ contentDirty: false });
    setHasRemoteChanges(false);
    setSaveError("");
  }, [currentSettings, form, kind]);

  useEffect(() => {
    loadCurrent();
  }, [loadCurrent]);

  const markDirty = () => {
    dirtyRef.current = true;
    form.setValue("contentDirty", true, { shouldDirty: true });
    setSaveError("");
    setSaved(false);
  };

  const updateEntry = (id: string, patch: Partial<ContentDraft>) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    );
    markDirty();
  };

  const reloadCurrent = async () => {
    dirtyRef.current = false;
    form.reset({ contentDirty: false });
    const result = await settings.refetch();
    if (!result.data) return;
    loadedSignatureRef.current = signature(result.data, kind);
    const nextEntries = draftsFromSettings(result.data, kind);
    setEntries(nextEntries.length ? nextEntries : [newDraft(kind)]);
    setHasRemoteChanges(false);
    setSaveError("");
  };

  const save = async () => {
    setSaveError("");
    setSaved(false);
    if (hasRemoteChanges) {
      setSaveError(
        "Die Inhalte wurden inzwischen geändert. Laden Sie zuerst den aktuellen Stand.",
      );
      return;
    }

    const normalized: any[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const title = entry.title.trim();
      const prompt = entry.prompt.trim();
      const lines = normalizedLines(entry.detailLines);
      if (!title || !prompt || !lines.length) {
        setSaveError(
          `Bitte vervollständigen Sie Titel, Haupttext und mindestens einen Schritt bei Eintrag ${index + 1}.`,
        );
        return;
      }
      if (lines.length > MAX_STEPS || lines.some((line) => line.length > 240)) {
        setSaveError(
          `Bitte verwenden Sie bei „${title}“ höchstens ${MAX_STEPS} Zeilen mit jeweils maximal 240 Zeichen.`,
        );
        return;
      }
      if (
        !Number.isInteger(entry.durationMinutes) ||
        entry.durationMinutes < 1 ||
        entry.durationMinutes > (kind === "movement" ? 30 : 60)
      ) {
        setSaveError(`Bitte prüfen Sie die Dauer bei „${title}“.`);
        return;
      }
      if (kind === "activation") {
        normalized.push({
          id: entry.id,
          title,
          prompt,
          instructions: lines,
          durationMinutes: entry.durationMinutes,
          category: entry.category,
        });
      } else if (kind === "movement") {
        const safetyNote = entry.safetyNote.trim();
        if (!safetyNote) {
          setSaveError(
            `Bitte ergänzen Sie einen Sicherheitshinweis bei „${title}“.`,
          );
          return;
        }
        normalized.push({
          id: entry.id,
          title,
          prompt,
          instructions: lines,
          durationMinutes: entry.durationMinutes,
          intensity: entry.intensity,
          seated: entry.seated,
          safetyNote,
        });
      } else {
        normalized.push({
          id: entry.id,
          title,
          prompt,
          followUpPrompts: lines,
          durationMinutes: entry.durationMinutes,
          theme: entry.theme,
        });
      }
    }

    try {
      const result = await updateApps({
        id: patient.id,
        values: { organization, [kind]: { entries: normalized } },
      }).unwrap();
      dirtyRef.current = false;
      const response = result || { [kind]: { entries: normalized } };
      loadedSignatureRef.current = signature(response, kind);
      setEntries(draftsFromSettings(response, kind));
      form.reset({ contentDirty: false });
      setHasRemoteChanges(false);
      setSaved(true);
    } catch {
      setSaveError(`${config.title} konnte nicht gespeichert werden.`);
    }
  };

  return (
    <SettingsContentWrapper
      allowScroll
      disabled={hasRemoteChanges}
      form={form}
      handleSubmit={form.handleSubmit}
      hideDelete
      hideSubmitButton={
        settings.isLoading || (!currentSettings && settings.isError)
      }
      isDirtyAlt={form.formState.isDirty || dirtyRef.current}
      loadingCrud={updateState.isLoading}
      mobileSubmitButtonTitle="Speichern"
      onSubmit={save}
      overviewUrl={`/${organization}/apps${routeLocation.search}`}
      sidebarBackButtonTitle="Apps"
      submitButtonTitle={`${config.title} speichern`}
      title={config.title}
    >
      {settings.isLoading ? (
        <InlineLoading description={`${config.title} wird geladen …`} />
      ) : settings.isError && !currentSettings ? (
        <LoadError title="Inhalte konnten nicht geladen werden." onReload={() => void settings.refetch()} />
      ) : (
        <>
          <SettingsIntro icon={<AppIcon icon={config.icon} />} title={<>{config.title} individuell gestalten</>}>
            <p>{config.intro}</p>
            {kind === "movement" ? (
              <small>
                Die Übungen ersetzen keine ärztliche oder therapeutische
                Empfehlung.
              </small>
            ) : null}
          </SettingsIntro>

          <Actions className={styles.wellbeingToolbar}>
            <div>
              <h3>Inhalte auf dem Gerät</h3>
              <p>
                {entries.length} von {MAX_ENTRIES}
              </p>
            </div>
            <Button
              type="button"
              icon={<AppIcon icon={IconPlus} />}
              disabled={entries.length >= MAX_ENTRIES}
              onClick={() => {
                setEntries((current) => [...current, newDraft(kind)]);
                markDirty();
              }}
            >
              {config.singular} hinzufügen
            </Button>
          </Actions>

          {hasRemoteChanges ? (
            <SettingsConflict onReload={() => void reloadCurrent()} />
          ) : null}
          {saveError ? (
            <Callout
              kind="error"
              role="alert"
              title={<> {saveError} </>}
            />
          ) : null}
          {saved ? (
            <Callout
              kind="success"
              role="status"
              title={<> Inhalte gespeichert. </>}
            />
          ) : null}

          <div className={styles.wellbeingEntryList}>
            {entries.map((entry, index) => (
              <Panel as="article" key={entry.id} className={styles.wellbeingEntryCard}>
                <header>
                  <div>
                    <span>{index + 1}</span>
                    <strong>{entry.title || config.singular}</strong>
                  </div>
                  <Button
                    small
                    kind="secondary"
                    type="button"
                    aria-label={`${entry.title || config.singular} entfernen`}
                    disabled={entries.length <= 1}
                    onClick={() => {
                      setEntries((current) =>
                        current.filter(({ id }) => id !== entry.id),
                      );
                      markDirty();
                    }}
                  >
                    <AppIcon icon={IconTrash} />
                  </Button>
                </header>

                <div className={styles.wellbeingFields}>
                  <TextInput
                    type="text"
                    maxLength={120}
                    value={entry.title}
                    onChange={(event) =>
                      updateEntry(entry.id, {
                        title: event.currentTarget.value,
                      })
                    }
                    id={`wellbeingcontentsettings-field-1-${entry.id}`}
                    className={styles.wellbeingWideField}
                    labelText="Titel"
                  />
                  <TextInput
                    type="number"
                    min={1}
                    max={kind === "movement" ? 30 : 60}
                    value={entry.durationMinutes}
                    onChange={(event) =>
                      updateEntry(entry.id, {
                        durationMinutes: Number(event.currentTarget.value),
                      })
                    }
                    id={`wellbeingcontentsettings-field-2-${entry.id}`}
                    labelText="Dauer in Minuten"
                  />
                  {kind === "activation" ? (
                    <Select
                      value={entry.category}
                      onChange={(event) =>
                        updateEntry(entry.id, {
                          category: event.currentTarget
                            .value as ContentDraft["category"],
                        })
                      }
                      id={`wellbeingcontentsettings-field-3-${entry.id}`}
                      labelText="Kategorie"
                    >
                      <option value="thinking">Denken</option>
                      <option value="perception">Wahrnehmung</option>
                      <option value="creative">Kreativität</option>
                      <option value="everyday">Alltag</option>
                    </Select>
                  ) : kind === "movement" ? (
                    <Select
                      value={entry.intensity}
                      onChange={(event) =>
                        updateEntry(entry.id, {
                          intensity: event.currentTarget
                            .value as ContentDraft["intensity"],
                        })
                      }
                      id={`wellbeingcontentsettings-field-4-${entry.id}`}
                      labelText="Intensität"
                    >
                      <option value="very_gentle">Sehr sanft</option>
                      <option value="gentle">Sanft</option>
                    </Select>
                  ) : (
                    <Select
                      value={entry.theme}
                      onChange={(event) =>
                        updateEntry(entry.id, {
                          theme: event.currentTarget
                            .value as ContentDraft["theme"],
                        })
                      }
                      id={`wellbeingcontentsettings-field-5-${entry.id}`}
                      labelText="Thema"
                    >
                      <option value="childhood">Kindheit</option>
                      <option value="family">Familie</option>
                      <option value="work">Arbeit und Beruf</option>
                      <option value="places">Orte und Heimat</option>
                      <option value="music">Musik</option>
                      <option value="traditions">Feste und Traditionen</option>
                      <option value="other">Anderes Thema</option>
                    </Select>
                  )}
                  <TextArea
                    rows={2}
                    maxLength={320}
                    value={entry.prompt}
                    onChange={(event) =>
                      updateEntry(entry.id, {
                        prompt: event.currentTarget.value,
                      })
                    }
                    id={`wellbeingcontentsettings-field-6-${entry.id}`}
                    className={styles.wellbeingWideField}
                    labelText={
                      kind === "biography"
                        ? "Erste Gesprächsfrage"
                        : "Einleitung auf dem Gerät"
                    }
                  />
                  <TextArea
                    rows={5}
                    value={entry.detailLines}
                    onChange={(event) =>
                      updateEntry(entry.id, {
                        detailLines: event.currentTarget.value,
                      })
                    }
                    id={`wellbeingcontentsettings-field-7-${entry.id}`}
                    className={styles.wellbeingWideField}
                    labelText={config.lineLabel}
                    helperText={
                      <>
                        {" "}
                        <small>
                          Mindestens eine, höchstens {MAX_STEPS} Zeilen.
                        </small>{" "}
                      </>
                    }
                  />
                  {kind === "movement" ? (
                    <>
                      <TextInput
                        type="text"
                        maxLength={240}
                        value={entry.safetyNote}
                        onChange={(event) =>
                          updateEntry(entry.id, {
                            safetyNote: event.currentTarget.value,
                          })
                        }
                        id={`wellbeingcontentsettings-field-8-${entry.id}`}
                        className={styles.wellbeingWideField}
                        labelText="Sicherheitshinweis"
                      />
                      <Checkbox
                        checked={entry.seated}
                        onChange={(event) =>
                          updateEntry(entry.id, {
                            seated: event.currentTarget.checked,
                          })
                        }
                        id={`wellbeingcontentsettings-field-9-${entry.id}`}
                        wrapperClassName={styles.wellbeingCheckbox}
                        labelText="Übung ist im Sitzen vorgesehen"
                      />
                    </>
                  ) : null}
                </div>
              </Panel>
            ))}
          </div>
        </>
      )}
    </SettingsContentWrapper>
  );
}
