import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppIcon } from "ui/AppIcon";
import { IconLibraryPhoto, IconPlus, IconTrash } from "@tabler/icons-react";
import {
  Actions,
  Callout,
  Button,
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
import styles from "./styles.module.scss";

const MAX_ENTRIES = 24;

type QuizDraft = {
  id: string;
  photoId: string;
  question: string;
  answer: string;
  conversationPrompt: string;
};

type PatientPhoto = {
  contentType?: string;
  id: string;
  caption?: string;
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

function draftFromEntry(value: unknown): QuizDraft | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (
    typeof entry.id !== "string" ||
    typeof entry.photoId !== "string" ||
    typeof entry.question !== "string" ||
    typeof entry.answer !== "string"
  ) {
    return null;
  }
  return {
    id: entry.id,
    photoId: entry.photoId,
    question: entry.question,
    answer: entry.answer,
    conversationPrompt:
      typeof entry.conversationPrompt === "string"
        ? entry.conversationPrompt
        : "",
  };
}

function draftsFromSettings(value: any): QuizDraft[] {
  return Array.isArray(value?.pictureQuiz?.entries)
    ? value.pictureQuiz.entries
        .map(draftFromEntry)
        .filter((entry: QuizDraft | null): entry is QuizDraft => Boolean(entry))
    : [];
}

function signature(value: any): string {
  return JSON.stringify(value?.pictureQuiz?.entries || []);
}

function newDraft(photo: PatientPhoto): QuizDraft {
  return {
    id: randomId(),
    photoId: photo.id,
    question: "Wer oder was ist auf diesem Foto zu sehen?",
    answer: photo.caption?.trim() || "Eine persönliche Erinnerung",
    conversationPrompt: "Was fällt Ihnen zu diesem Foto ein?",
  };
}

export default function PictureQuizSettings({
  patient,
  organization,
}: {
  patient: any;
  organization: string;
}) {
  const routeLocation = useLocation();
  const form = useForm<{ quizDirty: boolean }>({
    defaultValues: { quizDirty: false },
  });
  const settings = appsApi.useGetSingleAppsQuery(patient.id);
  const photos = appsApi.useGetPhotosQuery({ patientId: patient.id });
  const [getPhotoContent] = appsApi.useGetPhotoContentMutation();
  const [updateApps, updateState] = appsApi.useUpdateSingleAppsMutation();
  const [entries, setEntries] = useState<QuizDraft[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const photoUrlsRef = useRef<Record<string, string>>({});
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [hasRemoteChanges, setHasRemoteChanges] = useState(false);
  const dirtyRef = useRef(false);
  const loadedSignatureRef = useRef<string | null>(null);
  const currentSettings = settings.currentData;
  const patientPhotos = useMemo<PatientPhoto[]>(
    () =>
      (Array.isArray(photos.data) ? photos.data : []).filter(
        (photo: PatientPhoto) =>
          !photo.contentType || photo.contentType.startsWith("image/"),
      ),
    [photos.data],
  );

  const loadCurrent = useCallback(() => {
    if (!currentSettings) return;
    const nextSignature = signature(currentSettings);
    if (dirtyRef.current) {
      if (loadedSignatureRef.current !== nextSignature)
        setHasRemoteChanges(true);
      return;
    }
    loadedSignatureRef.current = nextSignature;
    setEntries(draftsFromSettings(currentSettings));
    form.reset({ quizDirty: false });
    setHasRemoteChanges(false);
    setSaveError("");
  }, [currentSettings, form]);

  useEffect(() => {
    loadCurrent();
  }, [loadCurrent]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const loaded = await Promise.all(
        patientPhotos.map(async (photo) => {
          try {
            const url = await getPhotoContent({
              patientId: patient.id,
              photoId: photo.id,
            }).unwrap();
            return [photo.id, url] as const;
          } catch {
            return null;
          }
        }),
      );
      if (!active) {
        loaded.forEach((entry) => entry && URL.revokeObjectURL(entry[1]));
        return;
      }
      const nextUrls = Object.fromEntries(
        loaded.filter(Boolean) as Array<readonly [string, string]>,
      );
      const previousUrls = Object.values(photoUrlsRef.current);
      photoUrlsRef.current = nextUrls;
      setPhotoUrls(nextUrls);
      previousUrls.forEach(URL.revokeObjectURL);
    };
    if (patientPhotos.length) void load();
    else {
      const previousUrls = Object.values(photoUrlsRef.current);
      photoUrlsRef.current = {};
      setPhotoUrls({});
      previousUrls.forEach(URL.revokeObjectURL);
    }
    return () => {
      active = false;
    };
  }, [getPhotoContent, patient.id, patientPhotos]);

  useEffect(
    () => () =>
      Object.values(photoUrlsRef.current).forEach(URL.revokeObjectURL),
    [],
  );

  const markDirty = () => {
    dirtyRef.current = true;
    form.setValue("quizDirty", true, { shouldDirty: true });
    setSaveError("");
    setSaved(false);
  };

  const updateEntry = (id: string, patch: Partial<QuizDraft>) => {
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    );
    markDirty();
  };

  const unusedPhotos = patientPhotos.filter(
    (photo) => !entries.some((entry) => entry.photoId === photo.id),
  );

  const reloadCurrent = async () => {
    dirtyRef.current = false;
    form.reset({ quizDirty: false });
    const result = await settings.refetch();
    if (!result.data) return;
    loadedSignatureRef.current = signature(result.data);
    setEntries(draftsFromSettings(result.data));
    setHasRemoteChanges(false);
    setSaveError("");
  };

  const save = async () => {
    setSaveError("");
    setSaved(false);
    if (hasRemoteChanges) {
      setSaveError(
        "Das Bilderquiz wurde inzwischen geändert. Laden Sie zuerst den aktuellen Stand.",
      );
      return;
    }

    const photoIds = new Set(patientPhotos.map(({ id }) => id));
    const usedPhotoIds = new Set<string>();
    const normalized: Array<Record<string, string>> = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const question = entry.question.trim();
      const answer = entry.answer.trim();
      const conversationPrompt = entry.conversationPrompt.trim();
      if (!photoIds.has(entry.photoId)) {
        setSaveError(
          `Das Foto bei Frage ${index + 1} ist nicht mehr vorhanden.`,
        );
        return;
      }
      if (usedPhotoIds.has(entry.photoId)) {
        setSaveError(
          "Jedes Foto kann nur einmal im Bilderquiz verwendet werden.",
        );
        return;
      }
      if (!question || !answer) {
        setSaveError(
          `Bitte ergänzen Sie Frage und Auflösung bei Karte ${index + 1}.`,
        );
        return;
      }
      usedPhotoIds.add(entry.photoId);
      normalized.push({
        id: entry.id,
        photoId: entry.photoId,
        question,
        answer,
        ...(conversationPrompt ? { conversationPrompt } : {}),
      });
    }

    try {
      const result = await updateApps({
        id: patient.id,
        values: { organization, pictureQuiz: { entries: normalized } },
      }).unwrap();
      const response = result || { pictureQuiz: { entries: normalized } };
      dirtyRef.current = false;
      loadedSignatureRef.current = signature(response);
      setEntries(draftsFromSettings(response));
      form.reset({ quizDirty: false });
      setHasRemoteChanges(false);
      setSaved(true);
    } catch {
      setSaveError("Das Bilderquiz konnte nicht gespeichert werden.");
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
      submitButtonTitle="Bilderquiz speichern"
      title="Persönliches Bilderquiz"
    >
      {settings.isLoading || photos.isLoading ? (
        <InlineLoading description="Bilderquiz wird geladen …" />
      ) : settings.isError && !currentSettings ? (
        <LoadError title="Bilderquiz konnte nicht geladen werden." onReload={() => void settings.refetch()} />
      ) : (
        <>
          <SettingsIntro icon={<AppIcon icon={IconLibraryPhoto} />} title="Erinnerungen spielerisch entdecken">
            <p>
              Jede Karte verbindet ein persönliches Foto mit einer Frage. Die
              Auflösung wird auf dem Gerät erst nach einer Berührung gezeigt.
            </p>
            <small>
              Das Quiz arbeitet ohne Zeitdruck und ohne Punktwertung.
            </small>
          </SettingsIntro>

          <Actions className={styles.toolbar}>
            <div>
              <h3>Quizkarten auf dem Gerät</h3>
              <p>
                {entries.length} von {MAX_ENTRIES}
              </p>
            </div>
            <Button
              type="button"
              icon={<AppIcon icon={IconPlus} />}
              disabled={!unusedPhotos.length || entries.length >= MAX_ENTRIES}
              onClick={() => {
                const photo = unusedPhotos[0];
                if (!photo) return;
                setEntries((current) => [...current, newDraft(photo)]);
                markDirty();
              }}
            >
              Quizkarte hinzufügen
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
              title={<> Bilderquiz gespeichert. </>}
            />
          ) : null}

          {!patientPhotos.length ? (
            <Empty title="Noch keine Fotos vorhanden">
              Laden Sie zuerst im Bereich „Fotos“ persönliche Bilder hoch.
            </Empty>
          ) : !entries.length ? (
            <Empty title="Noch keine Quizkarten vorhanden">
              Fügen Sie das erste persönliche Foto zum Bilderquiz hinzu.
            </Empty>
          ) : (
            <div className={styles.cardList}>
              {entries.map((entry, index) => {
                const photo = patientPhotos.find(
                  ({ id }) => id === entry.photoId,
                );
                const availablePhotos = patientPhotos.filter(
                  ({ id }) =>
                    id === entry.photoId ||
                    !entries.some(
                      (other) => other.id !== entry.id && other.photoId === id,
                    ),
                );
                return (
                  <Panel as="article" key={entry.id} className={styles.card}>
                    <header>
                      <div>
                        <span>{index + 1}</span>
                        <strong>{entry.question || "Neue Quizkarte"}</strong>
                      </div>
                      <Button
                        small
                        kind="secondary"
                        type="button"
                        aria-label={`Quizkarte ${index + 1} entfernen`}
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

                    <div className={styles.cardBody}>
                      <div className={styles.preview}>
                        {photoUrls[entry.photoId] ? (
                          <img
                            src={photoUrls[entry.photoId]}
                            alt={photo?.caption || "Persönliches Quizfoto"}
                          />
                        ) : (
                          <InlineLoading description="Foto wird geladen …" />
                        )}
                      </div>
                      <div className={styles.fields}>
                        <Select
                          value={entry.photoId}
                          onChange={(event) => {
                            const photoId = event.currentTarget.value;
                            const nextPhoto = patientPhotos.find(
                              ({ id }) => id === photoId,
                            );
                            updateEntry(entry.id, {
                              photoId,
                              ...(nextPhoto?.caption?.trim()
                                ? { answer: nextPhoto.caption.trim() }
                                : {}),
                            });
                          }}
                          id={`picturequizsettings-field-1-${entry.id}`}
                          labelText="Foto"
                        >
                          {!photo ? (
                            <option value={entry.photoId}>
                              Foto nicht mehr vorhanden
                            </option>
                          ) : null}
                          {availablePhotos.map((candidate, photoIndex) => (
                            <option key={candidate.id} value={candidate.id}>
                              {candidate.caption || `Foto ${photoIndex + 1}`}
                            </option>
                          ))}
                        </Select>
                        <TextArea
                          rows={2}
                          maxLength={320}
                          value={entry.question}
                          onChange={(event) =>
                            updateEntry(entry.id, {
                              question: event.currentTarget.value,
                            })
                          }
                          id={`picturequizsettings-field-2-${entry.id}`}
                          labelText="Frage"
                        />
                        <TextInput
                          type="text"
                          maxLength={240}
                          value={entry.answer}
                          onChange={(event) =>
                            updateEntry(entry.id, {
                              answer: event.currentTarget.value,
                            })
                          }
                          id={`picturequizsettings-field-3-${entry.id}`}
                          labelText="Auflösung"
                        />
                        <TextArea
                          rows={2}
                          maxLength={320}
                          value={entry.conversationPrompt}
                          onChange={(event) =>
                            updateEntry(entry.id, {
                              conversationPrompt: event.currentTarget.value,
                            })
                          }
                          id={`picturequizsettings-field-4-${entry.id}`}
                          labelText="Gesprächsimpuls nach der Auflösung (optional)"
                        />
                      </div>
                    </div>
                  </Panel>
                );
              })}
            </div>
          )}
        </>
      )}
    </SettingsContentWrapper>
  );
}
