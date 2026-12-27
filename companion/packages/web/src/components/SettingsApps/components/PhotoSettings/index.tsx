import MemoryMap from "./MemoryMap";
import Audiobooks from "./Audiobooks";
import PhotoReply from "./PhotoReply";
import FamilyPaper from "./FamilyPaper";
import { useHistory, useLocation } from "react-router-dom";
import AppSettingsPanel from "components/SettingsApps/AppSettingsPanel";
import VideoGreetings from "./VideoGreetings";
import { GalleryOptions, type Album, type Review } from "./GalleryOptions";
import VoiceMessageRecorder from "./VoiceMessageRecorder";
import { waitForUploadConnection } from "./uploadConnection";
import React, { useEffect, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconGripVertical,
  IconLibraryPhoto,
  IconMicrophone,
  IconMovie,
  IconPlus,
  IconQuote,
  IconTrash,
} from "@tabler/icons-react";
import {
  Accordion,
  AccordionItem,
  Actions,
  Button,
  Callout,
  Checkbox,
  ConfirmAction,
  Empty,
  Hint,
  InlineLoading,
  Modal,
  FilePicker,
  NativeInput,
  Panel,
  Pressable,
  Select,
  Stack,
  Tag,
  TextArea,
  TextInput,
} from "ui";
import { appsApi } from "ducks/appsApi";
import { Trans, useTranslation } from "react-i18next";
import fileBase64 from "../fileBase64";
import styles from "../../styles.module.scss";

type PhotoSettingsProps = {
  patient: any;
  organization: string;
};

type PatientMedia = {
  id: string;
  caption: string;
  description?: string;
  contentType: string;
  size: number;
  openedAt?: string | null;
};

type PhotoPresentation = {
  photoIds: string[];
  textIds: string[];
  startedAt: string;
  expiresAt: string;
};

type QuietPeriod = { start: string; end: string } | null;
type QuietHours = { weekdays: QuietPeriod; weekend: QuietPeriod; showClock: boolean };
const NO_QUIET_HOURS: QuietHours = { weekdays: null, weekend: null, showClock: true };

type HomeScreenText = {
  id: string;
  text: string;
  backgroundColor: string;
  textColor: string;
  openedAt?: string | null;
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 30 * 1024 * 1024;
const ACCEPTED_MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
]);

const isVideo = (contentType: string) => contentType.startsWith("video/");

export default function PhotoSettings({
  patient,
  organization,
}: PhotoSettingsProps) {
  const { t } = useTranslation();
  const appSettings = appsApi.useGetSingleAppsQuery(patient.id);
  const photos = appsApi.useGetPhotosQuery({ patientId: patient.id });
  const mailbox = appsApi.useGetFamilyMailboxQuery(
    { patientId: patient.id },
    { pollingInterval: 30_000, refetchOnFocus: true },
  );
  const replies = new Map<string, { heart?: boolean; voiceAt?: string }>(
    (mailbox.currentData || []).map((entry: { id: string }) => [entry.id, entry]),
  );
  const openedById = new Map<string, string | null>(
    (mailbox.currentData || []).map((entry: any) => [entry.id, entry.openedAt]),
  );
  const homeScreenTexts = appsApi.useGetHomeScreenTextsQuery({
    patientId: patient.id,
  });
  const [getPhotoContent] = appsApi.useGetPhotoContentMutation();
  const [uploadPhoto] = appsApi.useUploadPhotoMutation();
  const [reorderPhotoList, reorderState] = appsApi.useReorderPhotosMutation();
  const [deletePhoto] = appsApi.useDeletePhotoMutation();
  const [updatePhotoDescription, descriptionUpdateState] =
    appsApi.useUpdatePhotoDescriptionMutation();
  const [createHomeScreenText, createTextState] =
    appsApi.useCreateHomeScreenTextMutation();
  const [deleteHomeScreenText] = appsApi.useDeleteHomeScreenTextMutation();
  const homeScreenPresentation = appsApi.useGetPhotoHomeScreenPresentationQuery(
    { patientId: patient.id },
  );
  const [setPhotoHomeScreenPresentation, presentationState] =
    appsApi.useSetPhotoHomeScreenPresentationMutation();
  const [clearPhotoHomeScreenPresentation, clearPresentationState] =
    appsApi.useClearPhotoHomeScreenPresentationMutation();
  const [updateApps, photoPlaybackUpdateState] =
    appsApi.useUpdateSingleAppsMutation();
  const [orderedPhotos, setOrderedPhotos] = useState<PatientMedia[]>([]);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [selectedTextIds, setSelectedTextIds] = useState<string[]>([]);
  const [presentationDurationHours, setPresentationDurationHours] = useState(1);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const photoUrlsRef = useRef<Record<string, string>>({});
  const initializedSelectionForPatient = useRef<string | null>(null);
  const selectionTouched = useRef(false);
  const [progress, setProgress] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const batch = useRef<AbortController | null>(null);
  useEffect(() => {
    setIsUploading(false);
    return () => {
      batch.current?.abort();
      batch.current = null;
    };
  }, [patient.id, organization]);
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [dropTargetPhotoId, setDropTargetPhotoId] = useState<string | null>(
    null,
  );
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [deletingTextId, setDeletingTextId] = useState<string | null>(null);
  const history = useHistory();
  const location = useLocation<{ compose?: boolean }>();
  const [isTextModalOpen, setIsTextModalOpen] = useState(location.state?.compose === true);
  useEffect(() => {
    if (location.state?.compose) history.replace({ ...location, state: undefined });
  }, [history, location]);
  const [textDraft, setTextDraft] = useState("");
  const [textBackgroundColor, setTextBackgroundColor] = useState("#174EA6");
  const [textColor, setTextColor] = useState("#FFFFFF");
  const [textActionError, setTextActionError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");
  const [photoActionError, setPhotoActionError] = useState("");
  const [orderSuccess, setOrderSuccess] = useState("");
  const [presentationError, setPresentationError] = useState("");
  const [presentationSuccess, setPresentationSuccess] = useState("");
  const [photoAutoPlay, setPhotoAutoPlay] = useState(false);
  const [slideDurationSeconds, setSlideDurationSeconds] = useState("10");
  const [quietHours, setQuietHours] = useState<QuietHours>(NO_QUIET_HOURS);
  const changeQuietHours = (change: Partial<QuietHours>) => {
    setQuietHours((current) => ({ ...current, ...change }));
    setPhotoPlaybackError("");
    setPhotoPlaybackSuccess("");
  };
  const [photoPlaybackError, setPhotoPlaybackError] = useState("");
  const [photoPlaybackSuccess, setPhotoPlaybackSuccess] = useState("");
  const [editingDescription, setEditingDescription] = useState<{
    patientId: string;
    photoId: string;
    description: string;
  } | null>(null);
  const [descriptionError, setDescriptionError] = useState("");

  const activePresentation = homeScreenPresentation.currentData
    ?.photoPresentation as PhotoPresentation | null | undefined;
  const presentationIsLoading =
    presentationState.isLoading || clearPresentationState.isLoading;
  const textEntries = React.useMemo(
    () => (homeScreenTexts.data ?? []) as HomeScreenText[],
    [homeScreenTexts.data],
  );
  const selectedItemCount = selectedPhotoIds.length + selectedTextIds.length;
  const isLoadingItems = photos.isLoading || homeScreenTexts.isLoading;
  const hasItems = orderedPhotos.length > 0 || textEntries.length > 0;

  useEffect(() => {
    setOrderedPhotos((photos.data || []) as PatientMedia[]);
  }, [photos.data]);

  const gallery = appSettings.currentData?.photoGallery;
  const hasGallery = Boolean(gallery);
  const autoPlay = gallery?.autoPlay;
  const slideDuration = gallery?.slideDurationSeconds;
  const [albums, setAlbums] = useState<Album[]>([]);
  const [review, setReview] = useState<Review>();
  useEffect(() => {
    setAlbums(gallery?.albums ?? []);
    setReview(gallery?.review);
    setPhotoPlaybackSuccess("");
  }, [patient.id, gallery?.albums, gallery?.review]);
  const savedHours = gallery?.quietHours;
  useEffect(() => {
    setQuietHours(savedHours || NO_QUIET_HOURS);
  }, [savedHours, patient.id]);
  useEffect(() => {
    if (!hasGallery) return;
    setPhotoAutoPlay(autoPlay === true);
    setSlideDurationSeconds(String(slideDuration || 10));
  }, [hasGallery, autoPlay, slideDuration, patient.id]);

  useEffect(() => {
    initializedSelectionForPatient.current = null;
    selectionTouched.current = false;
    setSelectedPhotoIds([]);
    setSelectedTextIds([]);
  }, [patient.id]);

  useEffect(() => {
    if (!photos.data) return;
    const availablePhotoIds = new Set(
      (photos.data as PatientMedia[]).map(({ id }) => id),
    );
    setSelectedPhotoIds((current) =>
      current.filter((photoId) => availablePhotoIds.has(photoId)),
    );
  }, [photos.data]);

  useEffect(() => {
    if (!homeScreenTexts.data) return;
    const availableTextIds = new Set(textEntries.map(({ id }) => id));
    setSelectedTextIds((current) =>
      current.filter((textId) => availableTextIds.has(textId)),
    );
  }, [homeScreenTexts.data, textEntries]);

  useEffect(() => {
    if (
      !homeScreenPresentation.isSuccess ||
      !homeScreenPresentation.currentData ||
      initializedSelectionForPatient.current === patient.id
    )
      return;
    if (!selectionTouched.current) {
      setSelectedPhotoIds(activePresentation?.photoIds || []);
      setSelectedTextIds(activePresentation?.textIds || []);
    }
    initializedSelectionForPatient.current = patient.id;
  }, [
    activePresentation?.photoIds,
    activePresentation?.textIds,
    homeScreenPresentation.currentData,
    homeScreenPresentation.isSuccess,
    patient.id,
  ]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const entries = await Promise.all(
        (photos.data || []).map(async (photo: PatientMedia) => {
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
        entries.forEach((entry) => entry && URL.revokeObjectURL(entry[1]));
        return;
      }
      const nextUrls = Object.fromEntries(
        entries.filter(Boolean) as Array<readonly [string, string]>,
      );
      const previousUrls = Object.values(photoUrlsRef.current);
      photoUrlsRef.current = nextUrls;
      setPhotoUrls(nextUrls);
      previousUrls.forEach(URL.revokeObjectURL);
    };
    if (photos.data) void load();
    return () => {
      active = false;
    };
  }, [getPhotoContent, patient.id, photos.data]);

  useEffect(
    () => () =>
      Object.values(photoUrlsRef.current).forEach(URL.revokeObjectURL),
    [],
  );

  const uploadFiles = async (files: File[]) => {
    if (batch.current || !files.length) return;

    const validFiles = files.filter(
      (file) =>
        ACCEPTED_MEDIA_TYPES.has(file.type) &&
        file.size <= (isVideo(file.type) ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES),
    );
    const rejectedCount = files.length - validFiles.length;
    setUploadError("");
    setProgress("");
    setUploadSuccess("");
    setPhotoActionError("");
    setOrderSuccess("");

    if (!validFiles.length) {
      setUploadError(
        t("Please choose images or audio up to 10 MB, or videos up to 30 MB."),
      );
      return;
    }

    const controller = new AbortController();
    batch.current = controller;
    setIsUploading(true);
    let uploadedCount = 0;
    let failedCount = 0;
    let storageLimitReached = false;
    filesLoop: for (const file of validFiles) {
      if (controller.signal.aborted) return;
      try {
        const input = {
          patientId: patient.id, organization, uploadId: crypto.randomUUID(), description: "",
          contentType: file.type, data: await fileBase64(file),
        };
        for (let attempt = 0; ; attempt++) {
          if (controller.signal.aborted) return;
          const position = `Datei ${uploadedCount + failedCount + 1} von ${validFiles.length}`;
          if (navigator.onLine === false) {
            setProgress(position + " · Warte auf die Internetverbindung …");
            if (!await waitForUploadConnection(controller.signal)) {
              if (controller.signal.aborted) return;
              failedCount = validFiles.length - uploadedCount;
              break filesLoop;
            }
          }
          setProgress(position +
            (attempt ? " · Erneuter Versuch " + attempt : ""));
          try {
            await uploadPhoto(input).unwrap();
            break;
          } catch (error) {
            const status = (error as { status?: number | string }).status;
            if (attempt >= 2 || !(status === "FETCH_ERROR" || status === "TIMEOUT_ERROR" ||
              (typeof status === "number" && status >= 500 && status !== 507))) throw error;
            await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1000));
          }
        }
        uploadedCount += 1;
      } catch (error: any) {
        failedCount += 1;
        if (error?.data?.code === "organization_storage_quota_exceeded") {
          storageLimitReached = true;
        }
      }
    }
    if (controller.signal.aborted) return;
    if (navigator.onLine !== false) await photos.refetch();
    if (controller.signal.aborted) return;
    batch.current = null;
    setIsUploading(false);

    if (uploadedCount) {
      setUploadSuccess(
        uploadedCount === 1
          ? t("Media item uploaded.")
          : t("{{count}} media items uploaded.", { count: uploadedCount }),
      );
    }
    if (failedCount || rejectedCount) {
      const unavailableCount = failedCount + rejectedCount;
      setUploadError(
        storageLimitReached
          ? t(
              "The organization storage limit has been reached. Delete media or ask an administrator to increase the limit.",
            )
          : unavailableCount === 1
            ? t("One media item could not be uploaded.")
            : t("{{count}} media items could not be uploaded.", {
                count: unavailableCount,
              }),
      );
    }
  };

  const saveDescription = async () => {
    if (!editingDescription || descriptionUpdateState.isLoading) return;
    setDescriptionError("");
    try {
      await updatePhotoDescription({
        ...editingDescription,
        description: editingDescription.description.trim(),
      }).unwrap();
      setEditingDescription(null);
    } catch {
      setDescriptionError(
        t("The description could not be saved. Please try again."),
      );
    }
  };

  const savePhotoPlayback = async () => {
    setPhotoPlaybackError("");
    setPhotoPlaybackSuccess("");
    if (review && (!review.time || !(review.calendar || review.greetings || review.photos))) {
      setPhotoPlaybackError("Wähle die Uhrzeit und mindestens einen Inhalt für den Tagesrückblick.");
      return;
    }
    if (albums.some(album => !album.title.trim() || !album.photoIds.length)) {
      setPhotoPlaybackError("Jedes Fotoalbum braucht einen Titel und mindestens ein Bild.");
      return;
    }
    if ([quietHours.weekdays, quietHours.weekend].some(
      (period) => period && (!period.start || !period.end || period.start === period.end),
    )) {
      setPhotoPlaybackError(t("Choose two different times for each quiet period."));
      return;
    }
    const duration = Number(slideDurationSeconds);
    if (!Number.isInteger(duration) || duration < 3 || duration > 120) {
      setPhotoPlaybackError(
        t("Please choose a duration between 3 and 120 seconds."),
      );
      return;
    }
    try {
      await updateApps({
        id: patient.id,
        values: {
          organization,
          photoGallery: {
            albums, review,
            autoPlay: photoAutoPlay,
            slideDurationSeconds: duration,
            ...(quietHours.weekdays || quietHours.weekend ? { quietHours } : {}),
          },
        },
      }).unwrap();
      setPhotoPlaybackSuccess("Anzeige und Alben gespeichert.");
    } catch {
      setPhotoPlaybackError(t("The slideshow settings could not be saved."));
    }
  };

  const persistPhotoOrder = async (
    nextPhotos: PatientMedia[],
    previousPhotos: PatientMedia[],
  ) => {
    setOrderedPhotos(nextPhotos);
    setPhotoActionError("");
    setOrderSuccess("");
    try {
      await reorderPhotoList({
        patientId: patient.id,
        photoIds: nextPhotos.map(({ id }) => id),
      }).unwrap();
      setOrderSuccess(t("Media order saved."));
    } catch {
      setOrderedPhotos(previousPhotos);
      setPhotoActionError(t("The media order could not be saved."));
      await photos.refetch();
    }
  };

  const movePhoto = (sourceId: string, targetId: string) => {
    if (sourceId === targetId || reorderState.isLoading) return;
    const sourceIndex = orderedPhotos.findIndex(({ id }) => id === sourceId);
    const targetIndex = orderedPhotos.findIndex(({ id }) => id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;

    const nextPhotos = [...orderedPhotos];
    const [movedPhoto] = nextPhotos.splice(sourceIndex, 1);
    nextPhotos.splice(targetIndex, 0, movedPhoto);
    void persistPhotoOrder(nextPhotos, orderedPhotos);
  };

  const movePhotoBy = (photoId: string, offset: number) => {
    if (reorderState.isLoading) return;
    const sourceIndex = orderedPhotos.findIndex(({ id }) => id === photoId);
    const targetIndex = sourceIndex + offset;
    if (
      sourceIndex < 0 ||
      targetIndex < 0 ||
      targetIndex >= orderedPhotos.length
    )
      return;

    const nextPhotos = [...orderedPhotos];
    [nextPhotos[sourceIndex], nextPhotos[targetIndex]] = [
      nextPhotos[targetIndex],
      nextPhotos[sourceIndex],
    ];
    void persistPhotoOrder(nextPhotos, orderedPhotos);
  };

  const removePhoto = async (photoId: string) => {
    if (deletingPhotoId) return;
    setDeletingPhotoId(photoId);
    setPhotoActionError("");
    setOrderSuccess("");
    try {
      await deletePhoto({ patientId: patient.id, photoId }).unwrap();
      setAlbums(current => current.flatMap(album => {
        if (!album.photoIds.includes(photoId)) return [album];
        const photoIds = album.photoIds.filter(id => id !== photoId);
        return photoIds.length ? [{ ...album, photoIds }] : [];
      }));
      selectionTouched.current = true;
      setOrderedPhotos((current) => current.filter(({ id }) => id !== photoId));
      setSelectedPhotoIds((current) =>
        current.filter((selectedId) => selectedId !== photoId),
      );
      await photos.refetch();
    } catch {
      setPhotoActionError(t("The media item could not be deleted."));
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const togglePhotoSelection = (photoId: string) => {
    selectionTouched.current = true;
    setPresentationError("");
    setPresentationSuccess("");
    setSelectedPhotoIds((current) =>
      current.includes(photoId)
        ? current.filter((selectedId) => selectedId !== photoId)
        : [...current, photoId],
    );
  };

  const toggleTextSelection = (textId: string) => {
    selectionTouched.current = true;
    setPresentationError("");
    setPresentationSuccess("");
    setSelectedTextIds((current) =>
      current.includes(textId)
        ? current.filter((selectedId) => selectedId !== textId)
        : [...current, textId],
    );
  };

  const addTextCard = async () => {
    const normalizedText = textDraft.trim();
    if (!normalizedText || createTextState.isLoading) return;
    setTextActionError("");
    try {
      const created = (await createHomeScreenText({
        patientId: patient.id,
        organization,
        text: normalizedText,
        backgroundColor: textBackgroundColor,
        textColor,
      }).unwrap()) as HomeScreenText;
      selectionTouched.current = true;
      setSelectedTextIds((current) => [...current, created.id]);
      setTextDraft("");
      setIsTextModalOpen(false);
      await homeScreenTexts.refetch();
    } catch {
      setTextActionError(t("The text could not be added."));
    }
  };

  const removeTextCard = async (textId: string) => {
    if (deletingTextId) return;
    setDeletingTextId(textId);
    setTextActionError("");
    try {
      await deleteHomeScreenText({ patientId: patient.id, textId }).unwrap();
      selectionTouched.current = true;
      setSelectedTextIds((current) =>
        current.filter((selectedId) => selectedId !== textId),
      );
      await homeScreenTexts.refetch();
    } catch {
      setTextActionError(t("The text could not be deleted."));
    } finally {
      setDeletingTextId(null);
    }
  };

  const showSelectedPhotos = async () => {
    if (!selectedItemCount || presentationIsLoading) return;
    setPresentationError("");
    setPresentationSuccess("");
    const selectedIdsInGalleryOrder = orderedPhotos
      .filter(({ id }) => selectedPhotoIds.includes(id))
      .map(({ id }) => id);
    try {
      await setPhotoHomeScreenPresentation({
        patientId: patient.id,
        photoIds: selectedIdsInGalleryOrder,
        textIds: textEntries
          .filter(({ id }) => selectedTextIds.includes(id))
          .map(({ id }) => id),
        durationHours: presentationDurationHours,
      }).unwrap();
      setPresentationSuccess(
        selectedItemCount === 1
          ? t("The selected item is now shown on the device home screen.")
          : t(
              "The selected items are now shown alternately on the device home screen.",
            ),
      );
    } catch {
      setPresentationError(
        t("The items could not be shown on the device home screen."),
      );
    }
  };

  const stopPhotoPresentation = async () => {
    if (presentationIsLoading) return;
    setPresentationError("");
    setPresentationSuccess("");
    try {
      await clearPhotoHomeScreenPresentation({
        patientId: patient.id,
      }).unwrap();
      setPresentationSuccess(t("The home screen display was stopped."));
    } catch {
      setPresentationError(t("The home screen display could not be stopped."));
    }
  };

  return (
    <AppSettingsPanel title={t("Family mailbox")}>
      <Stack>
        <p>
          {t(
            "Share photos, videos, texts and voice messages with your family.",
          )}
        </p>
        <FilePicker
          label={t("Drop photos, videos or audio here")}
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime,audio/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav"
          multiple
          disabled={isUploading}
          onSelect={uploadFiles}
          dropHint={
            <>
              <span>{t("or click to choose files")}</span>
              <small>{t("Images and audio up to 10 MB · Videos up to 30 MB")}</small>
            </>
          }
        >
          {isUploading ? t("Uploading media...") : t("Drop photos, videos or audio here")}
        </FilePicker>
        {isUploading && <p role="status">{progress || "Upload wird vorbereitet …"}</p>}
        <Button
          kind="secondary"
          type="button"
          onClick={() => {
            setTextActionError("");
            setIsTextModalOpen(true);
          }}
        >
          <AppIcon icon={IconPlus} />
          {t("Add text")}
        </Button>
        <MemoryMap key={"map-" + patient.id} patientId={patient.id} organization={organization} />
        <VideoGreetings key={"greetings-" + patient.id} patient={patient} />
        <VoiceMessageRecorder
          key={patient.id}
          patientId={patient.id}
          organization={organization}
        />
        {uploadError && (
          <Callout
            kind="error"
            role="alert"
            title={<> {uploadError} </>}
          />
        )}
        {uploadSuccess && (
          <Callout
            kind="success"
            role="status"
            title={<> {uploadSuccess} </>}
          />
        )}
        {photoActionError && (
          <Callout
            kind="error"
            role="alert"
            title={<> {photoActionError} </>}
          />
        )}
        {orderSuccess && (
          <Callout
            kind="success"
            role="status"
            title={<> {orderSuccess} </>}
          />
        )}
        {textActionError && !isTextModalOpen ? (
          <Callout
            kind="error"
            role="alert"
            title={<> {textActionError} </>}
          />
        ) : null}
        <Accordion mountOnEnter>
          <AccordionItem header={<>Hörbücher</>}>
            {appSettings.currentData && <Audiobooks key={patient.id} books={appSettings.currentData.everyday?.books ?? []}
              organization={organization} patientId={patient.id} photos={photos.currentData || []} urls={photoUrls} />}
          </AccordionItem>
          <AccordionItem header={<>Familienzeitung</>}>
            <FamilyPaper key={patient.id} patientId={patient.id} photos={photos.currentData || []} urls={photoUrls} />
          </AccordionItem>
          <AccordionItem header={<> {"Anzeige, Alben und Tagesrückblick"} </>}>
            <Panel as="section" className={styles.photoPlaybackPanel}>
              <div>
                <h3>{t("Slideshow in the family mailbox")}</h3>
                <p>
                  {t(
                    "When autoplay is enabled, the device plays the media as a slideshow. The previous and next buttons remain available.",
                  )}
                </p>
              </div>
              {appSettings.isLoading ? (
                <InlineLoading
                  description={t("Loading slideshow settings...")}
                />
              ) : !gallery ? (
                <Callout kind="error">{t("Slideshow settings could not be loaded.")}</Callout>
              ) : (
                <div className={styles.photoPlaybackControls}>
                  <Checkbox
                    checked={photoAutoPlay}
                    onChange={(event) => {
                      setPhotoAutoPlay(event.target.checked);
                      setPhotoPlaybackError("");
                      setPhotoPlaybackSuccess("");
                    }}
                    disabled={photoPlaybackUpdateState.isLoading}
                    id={`photosettings-field-1`}
                    wrapperClassName={styles.photoPlaybackToggle}
                    labelText={t("Play automatically")}
                  />
                  {photoAutoPlay ? (
                    <TextInput
                      type="number"
                      min="3"
                      max="120"
                      step="1"
                      inputMode="numeric"
                      value={slideDurationSeconds}
                      onChange={(event) => {
                        setSlideDurationSeconds(event.target.value);
                        setPhotoPlaybackError("");
                        setPhotoPlaybackSuccess("");
                      }}
                      disabled={photoPlaybackUpdateState.isLoading}
                      id={`photosettings-field-2`}
                      className={styles.photoPlaybackDuration}
                      labelText={t("Seconds per photo")}
                      helperText={t(
                        "The slideshow advances automatically when a video ends.",
                      )}
                    />
                  ) : null}
                  <Stack>
                    <h3>{t("Quiet hours")}</h3>
                    <p>{t("The slideshow pauses and the idle screen goes dark. Overnight periods start on the selected day, in the device time zone. Calls and reminders still appear.")}</p>
                    {(["weekdays", "weekend"] as const).map((group) => {
                      const label = group === "weekdays" ? t("Monday to Friday") : t("Saturday and Sunday");
                      const period = quietHours[group];
                      return (
                        <div key={group} className={styles.photoPlaybackControls}>
                          <Checkbox
                            id={`quiet-${group}`}
                            checked={Boolean(period)}
                            disabled={photoPlaybackUpdateState.isLoading}
                            labelText={label}
                            onChange={(event) => changeQuietHours({
                              [group]: event.target.checked ? { start: "22:00", end: "07:00" } : null,
                            })}
                          />
                          {period && (["start", "end"] as const).map((field) => (
                            <TextInput
                              key={field}
                              type="time"
                              required
                              id={`quiet-${group}-${field}`}
                              labelText={field === "start" ? t("Quiet from") : t("Quiet until")}
                              aria-label={`${label} – ${field === "start" ? t("Quiet from") : t("Quiet until")}`}
                              value={period[field]}
                              disabled={photoPlaybackUpdateState.isLoading}
                              onChange={(event) => changeQuietHours({
                                [group]: { ...period, [field]: event.currentTarget.value },
                              })}
                            />
                          ))}
                        </div>
                      );
                    })}
                    {(quietHours.weekdays || quietHours.weekend) && (
                      <Checkbox
                        id="quiet-clock"
                        checked={quietHours.showClock}
                        labelText={t("Tap to show a dim clock for 15 seconds")}
                        disabled={photoPlaybackUpdateState.isLoading}
                        onChange={(event) => changeQuietHours({ showClock: event.target.checked })}
                      />
                    )}
                  </Stack>
                  <GalleryOptions albums={albums} review={review} photos={orderedPhotos} urls={photoUrls}
                    onAlbums={next => { setAlbums(next); setPhotoPlaybackSuccess(""); }}
                    onReview={next => { setReview(next); setPhotoPlaybackSuccess(""); }} />
                  <Button
                    kind="primary"
                    type="button"
                    onClick={() => void savePhotoPlayback()}
                    disabled={
                      appSettings.isLoading ||
                      photoPlaybackUpdateState.isLoading
                    }
                  >
                    {photoPlaybackUpdateState.isLoading
                      ? t("Saving slideshow settings...")
                      : "Anzeige und Alben speichern"}
                  </Button>
                </div>
              )}
              {photoPlaybackError ? (
                <Callout
                  kind="error"
                  role="alert"
                  title={<> {photoPlaybackError} </>}
                />
              ) : null}
              {photoPlaybackSuccess ? (
                <Callout
                  kind="success"
                  role="status"
                  title={<> {photoPlaybackSuccess} </>}
                />
              ) : null}
            </Panel>
          </AccordionItem>
        </Accordion>
        {isLoadingItems ? (
          <InlineLoading description={t("Loading content...")} />
        ) : hasItems ? (
          <>
            <Accordion mountOnEnter>
              <AccordionItem header={<> {t("Show on device home screen")} </>}>
                <Panel as="section" className={styles.photoPresentationPanel}>
                  <div className={styles.photoPresentationHeader}>
                    <span
                      className={styles.photoPresentationIcon}
                      aria-hidden="true"
                    >
                      <AppIcon icon={IconLibraryPhoto} />
                    </span>
                    <div>
                      <h3>{t("Show on device home screen")}</h3>
                      <p>
                        {t(
                          "Select photos, videos or texts. Multiple items change automatically.",
                        )}
                      </p>
                    </div>
                  </div>
                  <div className={styles.photoPresentationControls}>
                    <strong className={styles.photoSelectionCount}>
                      {t("{{count}} selected", { count: selectedItemCount })}
                    </strong>
                    <Select
                      value={presentationDurationHours}
                      onChange={(event) =>
                        setPresentationDurationHours(Number(event.target.value))
                      }
                      disabled={presentationIsLoading}
                      id={`photosettings-field-3`}
                      className={styles.photoPresentationDuration}
                      labelText={t("Duration")}
                    >
                      <option value={1}>{t("1 hour")}</option>
                      <option value={2}>{t("2 hours")}</option>
                      <option value={3}>{t("3 hours")}</option>
                      <option value={4}>{t("4 hours")}</option>
                      <option value={24}>{t("1 day")}</option>
                      <option value={48}>{t("2 days")}</option>
                    </Select>
                    <Button
                      kind="primary"
                      type="button"
                      disabled={!selectedItemCount || presentationIsLoading}
                      onClick={() => void showSelectedPhotos()}
                    >
                      {presentationState.isLoading
                        ? t("Starting display...")
                        : t("Show on home screen")}
                    </Button>
                    {activePresentation ? (
                      <Button
                        kind="secondary"
                        type="button"
                        disabled={presentationIsLoading}
                        onClick={() => void stopPhotoPresentation()}
                      >
                        {clearPresentationState.isLoading
                          ? t("Stopping display...")
                          : t("Stop display")}
                      </Button>
                    ) : null}
                  </div>
                  {activePresentation ? (
                    <Callout>
                      {t(
                        activePresentation.photoIds.length +
                          (activePresentation.textIds?.length || 0) ===
                          1
                          ? "Active until {{time}} · 1 item"
                          : "Active until {{time}} · {{count}} items",
                        {
                          time: new Intl.DateTimeFormat(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(activePresentation.expiresAt)),
                          count:
                            activePresentation.photoIds.length +
                            (activePresentation.textIds?.length || 0),
                        },
                      )}
                    </Callout>
                  ) : null}
                  {presentationError ? (
                    <Callout
                      kind="error"
                      role="alert"
                      title={<> {presentationError} </>}
                    />
                  ) : null}
                  {presentationSuccess ? (
                    <Callout
                      kind="success"
                      role="status"
                      title={<> {presentationSuccess} </>}
                    />
                  ) : null}
                </Panel>
              </AccordionItem>
            </Accordion>
            {orderedPhotos.length > 1 && (
              <Hint>
                <AppIcon icon={IconGripVertical} />
                {t(
                  "Reorder media for the slideshow. The mailbox shows new messages first.",
                )}
              </Hint>
            )}
            <div className={styles.photoGrid}>
              {orderedPhotos.map((photo, index) => (
                <Panel as="article" key={photo.id}
                  className={`${styles.photoCard} ${
                    selectedPhotoIds.includes(photo.id)
                      ? styles.photoCardSelected
                      : ""
                  } ${
                    draggedPhotoId === photo.id ? styles.photoCardDragging : ""
                  } ${
                    dropTargetPhotoId === photo.id
                      ? styles.photoCardDropTarget
                      : ""
                  }`}
                  onDragOver={(event) => {
                    if (!draggedPhotoId || draggedPhotoId === photo.id) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDropTargetPhotoId(photo.id);
                  }}
                  onDragLeave={() => {
                    if (dropTargetPhotoId === photo.id)
                      setDropTargetPhotoId(null);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const sourceId =
                      event.dataTransfer.getData("text/plain") ||
                      draggedPhotoId;
                    setDraggedPhotoId(null);
                    setDropTargetPhotoId(null);
                    if (sourceId) movePhoto(sourceId, photo.id);
                  }}>
                  <div className={styles.photoPreview}>
                    {!photo.contentType.startsWith("audio/") && (
                      <Checkbox
                        checked={selectedPhotoIds.includes(photo.id)}
                        onChange={() => togglePhotoSelection(photo.id)}
                        id={`photosettings-field-4-${photo.id}`}
                        wrapperClassName={styles.photoSelectionControl}
                        labelText={
                          <>
                            {" "}
                            <span>
                              <AppIcon
                                icon={IconCheck}
                              />
                              {selectedPhotoIds.includes(photo.id)
                                ? t("Selected")
                                : t("Select")}
                            </span>{" "}
                          </>
                        }
                      />
                    )}
                    {photoUrls[photo.id] ? (
                      photo.contentType.startsWith("audio/") ? (
                        <audio
                          src={photoUrls[photo.id]}
                          controls
                          preload="metadata"
                          aria-label={t("Voice message")}
                        />
                      ) : isVideo(photo.contentType) ? (
                        <video
                          src={photoUrls[photo.id]}
                          aria-label={photo.description || t("Video")}
                          muted
                          playsInline
                          controls
                          preload="metadata"
                        />
                      ) : (
                        <img
                          src={photoUrls[photo.id]}
                          alt={photo.description || t("Photo")}
                          draggable={false}
                        />
                      )
                    ) : (
                      <InlineLoading
                        description={<Trans>Loading photo...</Trans>}
                      />
                    )}
                    {photo.contentType.startsWith("audio/") ? (
                      <Tag className={styles.photoMediaTypeBadge}>
                        <AppIcon
                          icon={IconMicrophone}
                        />
                        {t("Voice message")}
                      </Tag>
                    ) : isVideo(photo.contentType) ? (
                      <Tag className={styles.photoMediaTypeBadge}>
                        <AppIcon
                          icon={IconMovie}
                        />
                        {t("Video")}
                      </Tag>
                    ) : null}
                  </div>
                  <div className={styles.photoCardContent}>
                    {replies.get(photo.id)?.heart && <Tag type="success">♥ Herz vom Gerät</Tag>}
                    {replies.get(photo.id)?.voiceAt && <PhotoReply
                      key={patient.id + photo.id + replies.get(photo.id)?.voiceAt}
                      patientId={patient.id} photoId={photo.id} />}
                    <span className={styles.photoCaption}>
                      {photo.description ||
                        `${photo.contentType.startsWith("audio/") ? t("Voice message") : isVideo(photo.contentType) ? t("Video") : t("Photo")} ${index + 1}`}
                    </span>
                    <small>
                      {t(
                        !mailbox.currentData || mailbox.isError
                          ? "Mailbox status unavailable"
                          : openedById.get(photo.id)
                            ? "Opened on device"
                            : "Not opened yet",
                      )}
                    </small>
                    <Button
                      type="button"
                      kind="tertiary"
                      onClick={() => {
                        setDescriptionError("");
                        setEditingDescription({
                          patientId: patient.id,
                          photoId: photo.id,
                          description: photo.description || "",
                        });
                      }}
                    >
                      {t("Edit description")}
                    </Button>
                    <Actions className={styles.photoCardActions}>
                      <div
                        className={styles.photoOrderControls}
                        aria-label={t("Change photo position")}
                      >
                        <Button
                          small
                          kind="secondary"
                          type="button"
                          onClick={() => movePhotoBy(photo.id, -1)}
                          disabled={index === 0 || reorderState.isLoading}
                          aria-label={t("Move photo one position earlier")}
                          title={t("Move earlier")}
                        >
                          <AppIcon icon={IconChevronLeft} />
                        </Button>
                        <Pressable
                          type="button"
                          className={styles.photoDragHandle}
                          draggable={!reorderState.isLoading}
                          disabled={
                            orderedPhotos.length < 2 || reorderState.isLoading
                          }
                          aria-label={t("Drag photo to a new position")}
                          title={t("Drag to reorder")}
                          onDragStart={(event) => {
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain", photo.id);
                            setDraggedPhotoId(photo.id);
                          }}
                          onDragEnd={() => {
                            setDraggedPhotoId(null);
                            setDropTargetPhotoId(null);
                          }}
                        >
                          <AppIcon icon={IconGripVertical} />
                        </Pressable>
                        <Button
                          small
                          kind="secondary"
                          type="button"
                          onClick={() => movePhotoBy(photo.id, 1)}
                          disabled={
                            index === orderedPhotos.length - 1 ||
                            reorderState.isLoading
                          }
                          aria-label={t("Move photo one position later")}
                          title={t("Move later")}
                        >
                          <AppIcon icon={IconChevronRight} />
                        </Button>
                      </div>
                      <ConfirmAction
                        kind="danger--secondary"
                        icon={<AppIcon icon={IconTrash} />}
                        aria-label={`${
                          photo.contentType.startsWith("audio/")
                            ? t("Delete voice message")
                            : isVideo(photo.contentType)
                              ? t("Delete video")
                              : t("Delete photo")
                        }: ${
                          photo.description ||
                          `${photo.contentType.startsWith("audio/") ? t("Voice message") : isVideo(photo.contentType) ? t("Video") : t("Photo")} ${index + 1}`
                        }`}
                        heading={
                          photo.contentType.startsWith("audio/")
                            ? t("Delete voice message")
                            : isVideo(photo.contentType)
                              ? t("Delete video")
                              : t("Delete photo")
                        }
                        confirmLabel={t("Delete")}
                        description={photo.description}
                        disabled={!!deletingPhotoId}
                        onConfirm={() => void removePhoto(photo.id)}
                      />
                    </Actions>
                  </div>
                </Panel>
              ))}
              {textEntries.map((entry) => (
                <Panel as="article" key={entry.id}
                  className={`${styles.photoCard} ${
                    selectedTextIds.includes(entry.id)
                      ? styles.photoCardSelected
                      : ""
                  }`}>
                  <div
                    className={`${styles.photoPreview} ${styles.photoTextPreview}`}
                    style={{
                      backgroundColor: entry.backgroundColor,
                      color: entry.textColor,
                    }}
                  >
                    <Checkbox
                      checked={selectedTextIds.includes(entry.id)}
                      onChange={() => toggleTextSelection(entry.id)}
                      id={`photosettings-field-5-${entry.id}`}
                      wrapperClassName={styles.photoSelectionControl}
                      labelText={
                        <>
                          {" "}
                          <span>
                            <AppIcon
                              icon={IconCheck}
                            />
                            {selectedTextIds.includes(entry.id)
                              ? t("Selected")
                              : t("Select")}
                          </span>{" "}
                        </>
                      }
                    />
                    <AppIcon
                      icon={IconQuote}
                      className={styles.photoTextQuoteIcon}
                    />
                    <p>{entry.text}</p>
                  </div>
                  <div className={styles.photoCardContent}>
                    <span className={styles.photoCaption}>{t("Text")}</span>
                    <small>
                      {t(
                        !mailbox.currentData || mailbox.isError
                          ? "Mailbox status unavailable"
                          : openedById.get(entry.id)
                            ? "Opened on device"
                            : "Not opened yet",
                      )}
                    </small>
                    <Actions className={styles.photoCardActions}>
                      <span className={styles.photoTextColors}>
                        <i style={{ backgroundColor: entry.backgroundColor }} />
                        <i style={{ backgroundColor: entry.textColor }} />
                      </span>
                      <ConfirmAction
                        kind="danger--secondary"
                        icon={<AppIcon icon={IconTrash} />}
                        aria-label={t("Delete text")}
                        heading={t("Delete text")}
                        confirmLabel={t("Delete")}
                        description={entry.text}
                        disabled={!!deletingTextId}
                        onConfirm={() => void removeTextCard(entry.id)}
                      />
                    </Actions>
                  </div>
                </Panel>
              ))}
            </div>
          </>
        ) : (
          <Empty title={t("No content found")}>
            {t("Upload media or add the first text for this patient.")}
          </Empty>
        )}
        {editingDescription?.patientId === patient.id ? (
          <Modal
            open
            inPortal
            modalHeading={t("Edit description")}
            primaryButtonText={
              descriptionUpdateState.isLoading
                ? t("Saving...")
                : t("Save description")
            }
            secondaryButtonText={t("Cancel")}
            primaryButtonDisabled={descriptionUpdateState.isLoading}
            onRequestClose={() => {
              if (!descriptionUpdateState.isLoading)
                setEditingDescription(null);
            }}
            onRequestSubmit={() => void saveDescription()}
          >
            <div className={styles.photoDescriptionModal}>
              <TextArea
                autoFocus
                value={editingDescription.description}
                disabled={descriptionUpdateState.isLoading}
                maxLength={500}
                rows={5}
                placeholder={t(
                  "For example: A summer afternoon with the family in the garden.",
                )}
                onChange={(event) =>
                  setEditingDescription({
                    ...editingDescription,
                    description: event.target.value,
                  })
                }
                id={`photosettings-field-6`}
                className={styles.photoTextField}
                labelText={t("Photo or video description (optional)")}
                helperText={
                  <>
                    {" "}
                    <small>
                      {editingDescription.description.length} / 500
                    </small>{" "}
                  </>
                }
              />
              <p>
                {t(
                  "This description appears in the navigation bar on the device. Leave it empty to show only the position. File names are never displayed.",
                )}
              </p>
              {descriptionError ? (
                <Callout
                  kind="error"
                  role="alert"
                  title={<> {descriptionError} </>}
                />
              ) : null}
            </div>
          </Modal>
        ) : null}
        {isTextModalOpen ? (
          <Modal
            open
            inPortal
            modalHeading={t("Add text")}
            primaryButtonText={
              createTextState.isLoading ? t("Adding text...") : t("Add text")
            }
            secondaryButtonText={t("Cancel")}
            primaryButtonDisabled={
              !textDraft.trim() || createTextState.isLoading
            }
            onRequestClose={() => setIsTextModalOpen(false)}
            onRequestSubmit={() => void addTextCard()}
          >
            <div className={styles.photoTextModal}>
              <TextArea
                autoFocus
                value={textDraft}
                maxLength={1000}
                rows={7}
                placeholder={t("Enter the text for the device...")}
                onChange={(event) => setTextDraft(event.target.value)}
                id={`photosettings-field-7`}
                className={styles.photoTextField}
                labelText={t("Text")}
                helperText={
                  <>
                    {" "}
                    <small>{textDraft.length} / 1000</small>{" "}
                  </>
                }
              />
              <div className={styles.photoTextColorFields}>
                <label>
                  <span>{t("Background color")}</span>
                  <NativeInput
                    type="color"
                    value={textBackgroundColor}
                    onChange={(event) =>
                      setTextBackgroundColor(event.target.value.toUpperCase())
                    }
                  />
                </label>
                <label>
                  <span>{t("Text color")}</span>
                  <NativeInput
                    type="color"
                    value={textColor}
                    onChange={(event) =>
                      setTextColor(event.target.value.toUpperCase())
                    }
                  />
                </label>
              </div>
              <div
                className={styles.photoTextModalPreview}
                style={{
                  backgroundColor: textBackgroundColor,
                  color: textColor,
                }}
              >
                {textDraft.trim() || t("Your text preview")}
              </div>
              {textActionError ? (
                <Callout
                  kind="error"
                  role="alert"
                  title={<> {textActionError} </>}
                />
              ) : null}
            </div>
          </Modal>
        ) : null}
      </Stack>
    </AppSettingsPanel>
  );
}
