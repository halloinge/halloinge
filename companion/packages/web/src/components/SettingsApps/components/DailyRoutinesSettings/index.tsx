import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconPlus, IconRefresh, IconSunHigh, IconTrash } from "@tabler/icons-react";
import {
  Actions,
  Callout,
  Button,
  Checkbox,
  Empty,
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

const MAX_ROUTINES = 24;
const MAX_OPTIONS = 5;
const WEEKDAYS = [
  { value: 1, short: "Mo", label: "Montag" },
  { value: 2, short: "Di", label: "Dienstag" },
  { value: 3, short: "Mi", label: "Mittwoch" },
  { value: 4, short: "Do", label: "Donnerstag" },
  { value: 5, short: "Fr", label: "Freitag" },
  { value: 6, short: "Sa", label: "Samstag" },
  { value: 0, short: "So", label: "Sonntag" },
] as const;

type RoutineKind = "check_in" | "routine";

type RoutineDraft = {
  id: string;
  kind: RoutineKind;
  title: string;
  prompt: string;
  time: string;
  daysOfWeek: number[];
  enabled: boolean;
  responseOptions: Array<{ id: string; label: string }>;
  snoozeMinutes: number | null;
};

type RoutineResponse = {
  id: string;
  routineId: string;
  kind: RoutineKind;
  title: string;
  occurrenceDate: string;
  scheduledTime: string;
  timeZone: string | null;
  response: { id: string; label: string };
  respondedAt: string;
};

function randomId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (token) => {
    const random = Math.floor(Math.random() * 16);
    return (token === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function defaultOptions(kind: RoutineKind) {
  return kind === "check_in"
    ? [
        { id: "good", label: "Gut" },
        { id: "okay", label: "Es geht" },
        { id: "need_help", label: "Ich brauche Unterstützung" },
      ]
    : [
        { id: "done", label: "Erledigt" },
        { id: "not_done", label: "Noch nicht erledigt" },
      ];
}

function newRoutine(): RoutineDraft {
  return {
    id: randomId(),
    kind: "check_in",
    title: "Täglicher Check-in",
    prompt: "Wie geht es Ihnen heute?",
    time: "09:00",
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    enabled: true,
    responseOptions: defaultOptions("check_in"),
    snoozeMinutes: 15,
  };
}

function routineDraft(value: any): RoutineDraft | null {
  if (!value || typeof value !== "object" || typeof value.id !== "string") {
    return null;
  }
  const kind: RoutineKind = value.kind === "routine" ? "routine" : "check_in";
  const responseOptions = Array.isArray(value.responseOptions)
    ? value.responseOptions.flatMap((option: any) =>
        typeof option?.id === "string" && typeof option?.label === "string"
          ? [{ id: option.id, label: option.label }]
          : [],
      )
    : defaultOptions(kind);
  return {
    id: value.id,
    kind,
    title: typeof value.title === "string" ? value.title : "",
    prompt: typeof value.prompt === "string" ? value.prompt : "",
    time: typeof value.time === "string" ? value.time : "09:00",
    daysOfWeek: Array.isArray(value.daysOfWeek)
      ? value.daysOfWeek.filter(
          (day: unknown) =>
            typeof day === "number" &&
            Number.isInteger(day) &&
            day >= 0 &&
            day <= 6,
        )
      : [],
    enabled: value.enabled !== false,
    responseOptions: responseOptions.length
      ? responseOptions
      : defaultOptions(kind),
    snoozeMinutes:
      typeof value.snoozeMinutes === "number" ? value.snoozeMinutes : null,
  };
}

function routineDrafts(value: any): RoutineDraft[] {
  return Array.isArray(value?.dailyRoutines?.entries)
    ? value.dailyRoutines.entries
        .map(routineDraft)
        .filter((entry: RoutineDraft | null): entry is RoutineDraft =>
          Boolean(entry),
        )
    : [];
}

function settingsSignature(value: any): string {
  return JSON.stringify(value?.dailyRoutines?.entries || []);
}

function nextOptionId(routine: RoutineDraft): string {
  const used = new Set(routine.responseOptions.map(({ id }) => id));
  for (let index = 1; index <= MAX_OPTIONS + 1; index += 1) {
    const candidate = `answer_${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `answer_${Date.now().toString(36)}`.slice(0, 32);
}

export default function DailyRoutinesSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const form = useForm<{ routinesDirty: boolean }>({
    defaultValues: { routinesDirty: false },
  });
  const settings = appsApi.useGetSingleAppsQuery(patient.id);
  const currentSettings = settings.currentData;
  const [updateApps, updateState] = appsApi.useUpdateSingleAppsMutation();
  const responses = appsApi.useGetDailyRoutineResponsesQuery(
    { patientId: patient.id, limit: 100 },
    { pollingInterval: 15_000, refetchOnFocus: true },
  );
  const [routines, setRoutines] = useState<RoutineDraft[]>([]);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [hasRemoteChanges, setHasRemoteChanges] = useState(false);
  const dirtyRef = useRef(false);
  const loadedSignatureRef = useRef<string | null>(null);

  const loadCurrentSettings = useCallback(() => {
    if (!currentSettings) return;
    const signature = settingsSignature(currentSettings);
    if (dirtyRef.current) {
      if (loadedSignatureRef.current !== signature) setHasRemoteChanges(true);
      return;
    }
    loadedSignatureRef.current = signature;
    setRoutines(routineDrafts(currentSettings));
    form.reset({ routinesDirty: false });
    setHasRemoteChanges(false);
    setSaveError("");
  }, [currentSettings, form]);

  useEffect(() => {
    loadCurrentSettings();
  }, [loadCurrentSettings]);

  const markDirty = () => {
    dirtyRef.current = true;
    form.setValue("routinesDirty", true, { shouldDirty: true });
    setSaved(false);
    setSaveError("");
  };

  const updateRoutine = (id: string, patch: Partial<RoutineDraft>) => {
    setRoutines((current) =>
      current.map((routine) =>
        routine.id === id ? { ...routine, ...patch } : routine,
      ),
    );
    markDirty();
  };

  const save = async () => {
    setSaveError("");
    setSaved(false);
    if (hasRemoteChanges) {
      setSaveError(
        "Die Routinen wurden inzwischen an anderer Stelle geändert. Laden Sie zuerst den aktuellen Stand.",
      );
      return;
    }

    const normalized: RoutineDraft[] = [];
    for (let index = 0; index < routines.length; index += 1) {
      const routine = routines[index];
      const title = routine.title.trim();
      const prompt = routine.prompt.trim();
      const responseOptions = routine.responseOptions.flatMap((option) => {
        const label = option.label.trim();
        return label ? [{ id: option.id, label }] : [];
      });
      if (!title) {
        setSaveError(
          `Bitte geben Sie für Eintrag ${index + 1} einen Titel ein.`,
        );
        return;
      }
      if (!prompt) {
        setSaveError(
          `Bitte geben Sie für „${title}“ eine Frage oder Erinnerung ein.`,
        );
        return;
      }
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(routine.time)) {
        setSaveError(
          `Bitte geben Sie für „${title}“ eine gültige Uhrzeit ein.`,
        );
        return;
      }
      if (!routine.daysOfWeek.length) {
        setSaveError(
          `Wählen Sie für „${title}“ mindestens einen Wochentag aus.`,
        );
        return;
      }
      if (!responseOptions.length) {
        setSaveError(`Legen Sie für „${title}“ mindestens eine Antwort fest.`);
        return;
      }
      normalized.push({
        ...routine,
        title,
        prompt,
        daysOfWeek: [...new Set(routine.daysOfWeek)].sort((a, b) => a - b),
        responseOptions,
      });
    }

    try {
      const result = await updateApps({
        id: patient.id,
        values: { organization, dailyRoutines: { entries: normalized } },
      }).unwrap();
      dirtyRef.current = false;
      loadedSignatureRef.current = settingsSignature(
        result || { dailyRoutines: { entries: normalized } },
      );
      setRoutines(
        routineDrafts(result || { dailyRoutines: { entries: normalized } }),
      );
      form.reset({ routinesDirty: false });
      setHasRemoteChanges(false);
      setSaved(true);
    } catch {
      setSaveError(
        "Die Check-ins und Routinen konnten nicht gespeichert werden.",
      );
    }
  };

  const reloadCurrent = async () => {
    dirtyRef.current = false;
    form.reset({ routinesDirty: false });
    const result = await settings.refetch();
    if (result.data) {
      loadedSignatureRef.current = settingsSignature(result.data);
      setRoutines(routineDrafts(result.data));
      setHasRemoteChanges(false);
      setSaveError("");
    }
  };

  const timeZone = currentSettings?.clock?.timeZone || "Gerätezeit";
  const responseEntries = (responses.currentData || []) as RoutineResponse[];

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
      submitButtonTitle="Routinen speichern"
      title="Check-ins & Routinen"
    >
      {settings.isLoading ? (
        <InlineLoading description="Routinen werden geladen …" />
      ) : settings.isError && !currentSettings ? (
        <LoadError title="Routinen konnten nicht geladen werden" onReload={() => void settings.refetch()} />
      ) : (
        <>
          <SettingsIntro icon={<AppIcon icon={IconSunHigh} />} title="Proaktive Begleitung planen">
            <p>
              Das Gerät zeigt die Frage oder Erinnerung zur gewählten Uhrzeit
              an. Antworten werden auch bei einer unterbrochenen Verbindung
              lokal gespeichert und später übertragen.
            </p>
            <small>Zeitzone: {timeZone}</small>
          </SettingsIntro>

          <Actions className={styles.dailyRoutinesToolbar}>
            <div>
              <h3>Geplante Einträge</h3>
              <p>
                {routines.length} von {MAX_ROUTINES}
              </p>
            </div>
            <Button
              type="button"
              icon={<AppIcon icon={IconPlus} />}
              disabled={routines.length >= MAX_ROUTINES}
              onClick={() => {
                setRoutines((current) => [...current, newRoutine()]);
                markDirty();
              }}
            >
              Eintrag hinzufügen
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
              title={<> Routinen gespeichert. </>}
            />
          ) : null}

          {routines.length ? (
            <div className={styles.dailyRoutinesList}>
              {routines.map((routine, index) => (
                <Panel as="article" key={routine.id} className={styles.dailyRoutineCard}>
                  <header>
                    <div>
                      <span className={styles.dailyRoutineNumber}>
                        {index + 1}
                      </span>
                      <div>
                        <strong>{routine.title || "Neuer Eintrag"}</strong>
                        <small>{routine.enabled ? "Aktiv" : "Pausiert"}</small>
                      </div>
                    </div>
                    <Button
                      small
                      kind="danger"
                      type="button"
                      aria-label={`${routine.title || "Eintrag"} entfernen`}
                      onClick={() => {
                        setRoutines((current) =>
                          current.filter(
                            (candidate) => candidate.id !== routine.id,
                          ),
                        );
                        markDirty();
                      }}
                    >
                      <AppIcon icon={IconTrash} />
                    </Button>
                  </header>

                  <div className={styles.dailyRoutineGrid}>
                    <Select
                      value={routine.kind}
                      onChange={(event) => {
                        const kind = event.currentTarget.value as RoutineKind;
                        updateRoutine(routine.id, {
                          kind,
                          responseOptions: defaultOptions(kind),
                        });
                      }}
                      id={`dailyroutinessettings-field-1-${routine.id}`}
                      labelText="Art"
                    >
                      <option value="check_in">Check-in</option>
                      <option value="routine">Tagesroutine</option>
                    </Select>
                    <TextInput
                      type="time"
                      value={routine.time}
                      required
                      onChange={(event) =>
                        updateRoutine(routine.id, {
                          time: event.currentTarget.value,
                        })
                      }
                      id={`dailyroutinessettings-field-2-${routine.id}`}
                      labelText="Uhrzeit"
                    />
                    <TextInput
                      type="text"
                      maxLength={120}
                      value={routine.title}
                      required
                      onChange={(event) =>
                        updateRoutine(routine.id, {
                          title: event.currentTarget.value,
                        })
                      }
                      id={`dailyroutinessettings-field-3-${routine.id}`}
                      className={styles.dailyRoutineTitleField}
                      labelText="Interner Titel"
                    />
                    <TextArea
                      maxLength={320}
                      rows={2}
                      value={routine.prompt}
                      required
                      onChange={(event) =>
                        updateRoutine(routine.id, {
                          prompt: event.currentTarget.value,
                        })
                      }
                      id={`dailyroutinessettings-field-4-${routine.id}`}
                      className={styles.dailyRoutinePromptField}
                      labelText="Text auf dem Gerät"
                    />
                  </div>

                  <fieldset className={styles.dailyRoutineWeekdays}>
                    <legend>Wochentage</legend>
                    {WEEKDAYS.map((day) => (
                      <Checkbox
                        checked={routine.daysOfWeek.includes(day.value)}
                        onChange={(event) =>
                          updateRoutine(routine.id, {
                            daysOfWeek: event.currentTarget.checked
                              ? [...routine.daysOfWeek, day.value]
                              : routine.daysOfWeek.filter(
                                  (value) => value !== day.value,
                                ),
                          })
                        }
                        id={`dailyroutinessettings-field-5-${routine.id}-${day.value}`}
                        key={day.value}
                        title={day.label}
                        labelText={day.short}
                      />
                    ))}
                  </fieldset>

                  <div className={styles.dailyRoutineOptions}>
                    <div>
                      <strong>Antworten auf dem Gerät</strong>
                      <small>Mindestens eine, höchstens {MAX_OPTIONS}</small>
                    </div>
                    {routine.responseOptions.map((option) => (
                      <div
                        key={option.id}
                        className={styles.dailyRoutineOptionRow}
                      >
                        <TextInput
                          type="text"
                          maxLength={80}
                          value={option.label}
                          aria-label="Antworttext"
                          onChange={(event) =>
                            updateRoutine(routine.id, {
                              responseOptions: routine.responseOptions.map(
                                (candidate) =>
                                  candidate.id === option.id
                                    ? {
                                        ...candidate,
                                        label: event.currentTarget.value,
                                      }
                                    : candidate,
                              ),
                            })
                          }
                          id={`dailyroutinessettings-field-6-${routine.id}-${option.id}`}
                        />
                        <Button
                          small
                          kind="secondary"
                          type="button"
                          aria-label={`Antwort ${option.label} entfernen`}
                          disabled={routine.responseOptions.length <= 1}
                          onClick={() =>
                            updateRoutine(routine.id, {
                              responseOptions: routine.responseOptions.filter(
                                (candidate) => candidate.id !== option.id,
                              ),
                            })
                          }
                        >
                          <AppIcon icon={IconTrash} />
                        </Button>
                      </div>
                    ))}
                    {routine.responseOptions.length < MAX_OPTIONS ? (
                      <Button
                        kind="primary"
                        type="button"
                        onClick={() =>
                          updateRoutine(routine.id, {
                            responseOptions: [
                              ...routine.responseOptions,
                              {
                                id: nextOptionId(routine),
                                label: "Neue Antwort",
                              },
                            ],
                          })
                        }
                      >
                        <AppIcon icon={IconPlus} /> Antwort hinzufügen
                      </Button>
                    ) : null}
                  </div>

                  <div className={styles.dailyRoutineToggles}>
                    <Checkbox
                      checked={routine.enabled}
                      onChange={(event) =>
                        updateRoutine(routine.id, {
                          enabled: event.currentTarget.checked,
                        })
                      }
                      id={`dailyroutinessettings-field-7-${routine.id}`}
                      labelText="Eintrag aktiv"
                    />
                    <Checkbox
                      checked={routine.snoozeMinutes !== null}
                      onChange={(event) =>
                        updateRoutine(routine.id, {
                          snoozeMinutes: event.currentTarget.checked
                            ? 15
                            : null,
                        })
                      }
                      id={`dailyroutinessettings-field-8-${routine.id}`}
                      labelText="Später erinnern erlauben"
                    />
                    {routine.snoozeMinutes !== null ? (
                      <Select
                        value={routine.snoozeMinutes}
                        onChange={(event) =>
                          updateRoutine(routine.id, {
                            snoozeMinutes: Number(event.currentTarget.value),
                          })
                        }
                        id={`dailyroutinessettings-field-9-${routine.id}`}
                        labelText="Nach"
                      >
                        <option value={5}>5 Minuten</option>
                        <option value={10}>10 Minuten</option>
                        <option value={15}>15 Minuten</option>
                        <option value={30}>30 Minuten</option>
                        <option value={60}>1 Stunde</option>
                      </Select>
                    ) : null}
                  </div>
                </Panel>
              ))}
            </div>
          ) : (
            <Empty title="Noch keine Check-ins oder Routinen">
              Fügen Sie den ersten Eintrag hinzu, um den Tagesablauf proaktiv zu
              begleiten.
            </Empty>
          )}

          <section className={styles.dailyRoutineHistory}>
            <header>
              <div>
                <h3>Letzte Antworten</h3>
                <p>Rückmeldungen des gekoppelten Geräts</p>
              </div>
              <Button
                type="button"
                icon={<AppIcon icon={IconRefresh} />}
                disabled={responses.isFetching}
                onClick={() => void responses.refetch()}
              >
                Aktualisieren
              </Button>
            </header>
            {responses.isLoading ? (
              <InlineLoading description="Antworten werden geladen …" />
            ) : responses.isError ? (
              <Callout
                kind="error"
                role="alert"
                title={<> Antworten konnten nicht geladen werden. </>}
              />
            ) : responseEntries.length ? (
              <div className={styles.dailyRoutineHistoryList}>
                {responseEntries.map((entry) => (
                  <Panel as="article" key={entry.id}>
                    <div>
                      <strong>{entry.title}</strong>
                      <span>{entry.response.label}</span>
                    </div>
                    <time dateTime={entry.respondedAt}>
                      {new Intl.DateTimeFormat("de-DE", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        ...(entry.timeZone ? { timeZone: entry.timeZone } : {}),
                      }).format(new Date(entry.respondedAt))}
                    </time>
                  </Panel>
                ))}
              </div>
            ) : (
              <Empty compact>
                Noch keine Rückmeldungen vorhanden.
              </Empty>
            )}
          </section>
        </>
      )}
    </SettingsContentWrapper>
  );
}
