import { albumOrder, type Album } from "@/lib/gallery";
import { MediaChoices } from "./MediaChoices";
import MemoryMap from "./MemoryMap";
import { useMemories } from "./useMemories";
import AudiobookShelf from "./AudiobookShelf";
import { BookCardContext } from "@/lib/BookCardContext";
import { useFamilyPhoto } from "../VideoCall/useFamilyPhoto";
import { VoiceReply } from "./PhotoReply";
import PaperPage from "./PaperPage";
import { useReadingPages } from "@/components/DeviceUI/useReadingPages";
import { accessDenied, offlinePatient } from "@/lib/offlineProfile";
import { loadSavedPhotos, savedPhotoIds, toggleSavedPhoto } from "./offlinePhotos";
import { useGetPairedDeviceIdentityQuery } from "@/store/deviceSettingsApi";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { QuietHoursContext } from "@/lib/useQuietHours";
import { useRegisterActiveAppControls } from "../DeviceControl";
import { COMPANION_PHOTOS_REFRESH_EVENT } from "../CompanionBridge/events";
import {
  revokeCompanionPhotoUrls,
  type CompanionDisplayPhoto,
} from "./companionPhotos";
import { getDeviceCredential } from "@/lib/devicePairing";
import { usePendingChange } from "@/lib/usePendingChange";
import { outboxFor } from "@/lib/pendingChanges";
import { loadDeviceMailbox, markMailboxOpened, textPages } from "./familyMailbox";
import { AccessibleButton, ContentNavigation, MediaTransportControls, ReturnButton, VideoPlayerControls, ScreenState } from "@/components/DeviceUI";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import styles from "./photosApp.module.scss";

// Local examples are display-only and never receive mailbox read receipts.
const BUILT_IN_POSTS = [
  {
    id: "built-in-bergsee",
    src: "/photos/bergsee.jpg",
    title: "Beispielfoto: Bergsee im Herbst",
    description: "Beispielfoto: Bergsee im Herbst",
    alt: "Ein ruhiger Bergsee spiegelt Berge, Wolken und herbstliche Bäume.",
    contentType: "image/jpeg",
  },
  {
    id: "built-in-video",
    src: "/photos/wasserfall.mp4",
    title: "Beispielvideo: Wasserfall im Garten (ohne Ton)",
    description: "Beispielvideo: Wasserfall im Garten (ohne Ton)",
    alt: "Ein kleiner Wasserfall zwischen Felsen, grünen Bäumen und roten Blättern. Ohne Ton.",
    contentType: "video/mp4",
  },
  {
    id: "built-in-message",
    src: "",
    title: "Beispielnachricht",
    description: "Beispielnachricht",
    alt: "Beispielnachricht",
    contentType: "text/plain",
    text: "Hallo! Einen schönen Tag und liebe Grüße. Hier können später Fotos, Videos und Nachrichten von Familie und Freunden erscheinen.",
  },
] as const satisfies readonly CompanionDisplayPhoto[];

type GalleryStatus = "ready" | "loading" | "refreshing" | "empty" | "error";

function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "name" in error &&
      error.name === "AbortError",
  );
}

export default function PhotosApp({ onReturn, shortcutTarget }: { shortcutTarget?: string; onReturn: () => void }) {
  const settings = useGetDeviceSettingsQuery().currentData;
  const books = settings?.books;
  const albums = settings?.photoGallery?.albums;
  const [picked, pick] = useState<{ patient: string; id: string }>();
  const [position, select] = useState(0);
  const identity = useGetPairedDeviceIdentityQuery();
  const patient = accessDenied(identity.error) ? null :
    identity.isError ? offlinePatient() : identity.currentData?.patientId;
  const card = useContext(BookCardContext);
  const stories = useMemories();
  const [showMap, setShowMap] = useState(false);
  const [shelf, showShelf] = useState(false);
  if (patient && books?.length && (shelf || books.some(book => book.id === card.id))) {
    return <AudiobookShelf key={patient + (card.id || "")} books={books} patient={patient}
      onReturn={() => { card.clear(); showShelf(false); }} />;
  }
  if (showMap && patient) return <MemoryMap stories={stories} onReturn={() => setShowMap(false)} />;
  const hasAlbums = !!(patient && albums?.length);
  const direct = albums?.find(item => item.id === (card.album ?? shortcutTarget));
  const album = direct ?? albums?.find(item => item.id === picked?.id);
  if (patient && !direct && hasAlbums && albums && (picked?.patient !== patient || (picked.id !== "all" && !album))) {
    const choices = [{ id: "all", title: "Alle Beiträge" }, ...albums];
    return <MediaChoices id="photos" title="Fotoalben" labels={choices.map(choice => choice.title)}
      position={position} select={select} open={index => pick({ patient, id: choices[index].id })} onReturn={onReturn} />;
  }
  return <Gallery key={(patient ?? "unassigned") + (album?.id ?? "")} album={hasAlbums ? album : undefined}
    onReturn={hasAlbums && !direct ? () => pick(undefined) : onReturn} openMap={patient && stories.length ? () => setShowMap(true) : undefined} openBooks={patient && books?.length ? () => showShelf(true) : undefined} />;
}

function Gallery({ onReturn, openBooks, openMap, album }: { album?: Album; onReturn: () => void; openMap?: () => void; openBooks?: () => void }) {
  const t = useDeviceText();
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const quiet = useContext(QuietHoursContext);
  const slideshow = album?.autoPlay ?? (deviceSettings?.photoGallery?.autoPlay === true);
  const [paused, setPaused] = useState(false);
  const family = useFamilyPhoto();
  const [recording, setRecording] = useState(false);
  const autoPlay = slideshow && !paused && !quiet && !recording && !family.active;
  const slideDurationSeconds =
    deviceSettings?.photoGallery?.slideDurationSeconds ?? 10;
  const deviceCredential = useMemo(() => getDeviceCredential(), []);
  const [photos, setPhotos] = useState<readonly CompanionDisplayPhoto[]>(() =>
    deviceCredential ? [] : BUILT_IN_POSTS,
  );
  const [waitingForWifi, setWaitingForWifi] = useState(false);
  const [galleryStatus, setGalleryStatus] = useState<GalleryStatus>(() =>
    deviceCredential ? "loading" : "ready",
  );
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentIndexRef = useRef(0);
  const photosRef = useRef<readonly CompanionDisplayPhoto[]>(photos);
  const remoteObjectUrlsRef = useRef<readonly CompanionDisplayPhoto[]>([]);
  const currentPhoto = photos[currentIndex];
  const identity = useGetPairedDeviceIdentityQuery();
  const patient = accessDenied(identity.error) ? null :
    identity.isError ? offlinePatient() : identity.currentData?.patientId;
  const [hearts, setHearts] = useState<Record<string, boolean>>({});
  const [pendingHeart, setPendingHeart] = useState(false);
  const [heartError, setHeartError] = useState(false);
  useEffect(() => {
    if (!patient) return;
    return outboxFor(patient).subscribe((item, saved) => {
      if (item.kind !== "heart") return;
      if (saved) setHearts(previous => ({ ...previous, [item.id]: item.value }));
      if (item.id === currentPhoto?.id) setHeartError(!saved);
    });
  }, [patient, currentPhoto?.id]);
  const image = currentPhoto?.kind === "media" && currentPhoto.contentType.startsWith("image/");
  const resource = { kind: "heart" as const, id: currentPhoto?.id };
  const waiting = usePendingChange(patient, resource);
  const liked = waiting ?? hearts[currentPhoto?.id] ?? currentPhoto?.heart ?? false;
  const heart = async () => {
    if (!currentPhoto || pendingHeart) return { message: "Bitte kurz warten." };
    setPendingHeart(true);
    const status = patient ? await outboxFor(patient).submit(resource, !liked) : "failed";
    const ok = status !== "failed";
    setHeartError(!ok);
    setPendingHeart(false);
    if (status === "queued") return { message: "Gespeichert. Die Änderung wird bei Verbindung gesendet." };
    return { message: !ok ? "Bitte erneut versuchen." : liked ? "Herz zurückgenommen." : "Herz gesendet." };
  };
  const showPhoto = async () => ({
    message: await family.show(currentPhoto.src) ? "Bild im Anruf gezeigt." : "Bild konnte nicht gezeigt werden.",
  });
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const saved = Boolean(currentPhoto && savedIds.includes(currentPhoto.id));
  const canSave = Boolean(patient && currentPhoto?.kind === "media" &&
    currentPhoto.contentType.startsWith("image/") && typeof caches !== "undefined");
  useEffect(() => {
    let active = true;
    setSavedIds([]);
    if (patient) void savedPhotoIds(patient).then(ids => {
      if (active) setSavedIds(ids);
    }).catch(() => {});
    return () => { active = false; };
  }, [patient, refreshVersion]);
  const toggleSaved = async () => {
    if (!patient || !currentPhoto || saving) return { message: "Speichern gerade nicht möglich." };
    setSaving(true);
    setSaveError(false);
    try {
      const kept = await toggleSavedPhoto(patient, currentPhoto);
      setSavedIds(await savedPhotoIds(patient));
      return { message: kept ? "Foto auf dem Gerät gespeichert." : "Lokale Kopie entfernt." };
    } catch {
      setSaveError(true);
      return { message: "Die Änderung konnte nicht gespeichert werden." };
    } finally { setSaving(false); }
  };
  const [messagePage, setTextPage] = useState(0);
  const paper = currentPhoto?.paper;
  const reading = useReadingPages<HTMLDivElement>(paper ? [currentPhoto.id, currentPhoto.text, paper.photo?.src].join("|") : "");
  const messagePages = textPages(currentPhoto?.text || '');
  const pageCount = paper ? reading.total : messagePages.length;
  const textPage = paper ? reading.page - 1 : messagePage;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoReady, setVideoReady] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (quiet) {
      videoRef.current?.pause();
      audioRef.current?.pause();
    } else if (slideshow && !currentPhoto?.greetingPoster) {
      void videoRef.current?.play().catch(() => { /* Manual playback remains available. */ });
    }
  }, [quiet, slideshow, currentPhoto?.greetingPoster]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const opened = useRef(new Set<string>());
  const acknowledgeOpened = useCallback(() => {
    if (!deviceCredential || !currentPhoto?.kind || currentPhoto.openedAt || opened.current.has(currentPhoto.id) || document.visibilityState !== 'visible') return;
    const id = currentPhoto.id;
    opened.current.add(id);
    void markMailboxOpened(deviceCredential, currentPhoto).then(success => {
      if (!success) opened.current.delete(id);
    });
  }, [currentPhoto, deviceCredential]);
  useEffect(() => {
    setTextPage(0);
    setIsPlaying(false);
    setMediaError('');
    setVideoReady(false);
  }, [currentPhoto?.id, currentPhoto?.src]);
  useEffect(() => {
    if (!currentPhoto?.text || !currentPhoto.kind || textPage !== messagePages.length - 1) return;
    const timeout = window.setTimeout(acknowledgeOpened, 1000);
    return () => window.clearTimeout(timeout);
  }, [acknowledgeOpened, currentPhoto?.kind, currentPhoto?.text, messagePages.length, textPage]);
  const toggleAudio = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return { ok: false as const, error: { code: 'not_available', message: 'Keine Sprachnachricht ausgewählt.' } };
    try {
      if (audio.paused) await audio.play();
      else audio.pause();
      setMediaError('');
      return { message: audio.paused ? 'Wiedergabe pausiert.' : 'Sprachnachricht wird abgespielt.' };
    } catch {
      setMediaError('Die Sprachnachricht konnte nicht abgespielt werden. Bitte erneut versuchen.');
      return { ok: false as const, error: { code: 'not_available', message: 'Wiedergabe nicht möglich.' } };
    }
  }, []);
  const toggleVideo = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return { ok: false as const, error: { code: "not_available", message: "Kein Video ausgewählt." } };
    try {
      if (video.paused || video.ended) {
        if (video.error) video.load();
        await video.play();
      } else video.pause();
      if (videoRef.current === video) setMediaError("");
      return { message: video.paused ? "Video pausiert." : "Video wird abgespielt." };
    } catch {
      if (videoRef.current === video) {
        setMediaError("Das Video konnte nicht gestartet werden. Tippe auf Abspielen, um es erneut zu versuchen.");
      }
      return { ok: false as const, error: { code: "not_available", message: "Das Video konnte nicht gestartet werden." } };
    }
  }, []);
  const seekVideo = useCallback((offset: number) => {
    const video = videoRef.current;
    if (!video || video.readyState === 0 || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + offset));
  }, []);
  const isVideo = Boolean(currentPhoto?.contentType.startsWith("video/"));
  const currentMediaLabel = currentPhoto?.contentType.startsWith("video/")
    ? "Video"
    : currentPhoto?.contentType.startsWith("audio/") ? "Sprachnachricht" : currentPhoto?.text ? "Nachricht" : "Foto";
  const hasPreviousPhoto = currentIndex > 0;
  const hasNextPhoto = currentIndex < photos.length - 1;

  const replacePhotos = useCallback(
    (nextPhotos: readonly CompanionDisplayPhoto[]) => {
      const selectedId = photosRef.current[currentIndexRef.current]?.id ?? null;
      const matchingIndex = selectedId
        ? nextPhotos.findIndex((photo) => photo.id === selectedId)
        : -1;
      const nextIndex =
        matchingIndex >= 0
          ? matchingIndex
          : Math.min(
              currentIndexRef.current,
              Math.max(0, nextPhotos.length - 1),
            );
      photosRef.current = nextPhotos;
      currentIndexRef.current = nextIndex;
      setPhotos(nextPhotos);
      setCurrentIndex(nextIndex);
    },
    [],
  );

  const photoState = useCallback((index = currentIndexRef.current) => {
    const currentPhotos = photosRef.current;
    const photo = currentPhotos[index];
    return {
      photoNumber: photo ? index + 1 : 0,
      photoCount: currentPhotos.length,
      photoTitle: photo?.title || null,
      photoDescription: photo?.alt || null,
      galleryStatus,
      hasPrevious: Boolean(photo && index > 0),
      hasNext: Boolean(photo && index < currentPhotos.length - 1),
    };
  }, [galleryStatus]);

  const showPreviousPhoto = useCallback(() => {
    const currentPhotos = photosRef.current;
    if (currentPhotos.length === 0) {
      return {
        message: "Es sind noch keine Beiträge verfügbar.",
        state: photoState(0),
      };
    }
    const previousIndex = currentIndexRef.current;
    const nextIndex = Math.max(0, previousIndex - 1);
    currentIndexRef.current = nextIndex;
    setCurrentIndex(nextIndex);

    return {
      message:
        nextIndex === previousIndex
          ? `Der erste Beitrag „${currentPhotos[nextIndex].title}“ wird bereits angezeigt.`
          : `Der vorherige Beitrag „${currentPhotos[nextIndex].title}“ wird jetzt angezeigt.`,
      state: photoState(nextIndex),
    };
  }, [photoState]);

  const showNextPhoto = useCallback(() => {
    const currentPhotos = photosRef.current;
    if (currentPhotos.length === 0) {
      return {
        message: "Es sind noch keine Beiträge verfügbar.",
        state: photoState(0),
      };
    }
    const previousIndex = currentIndexRef.current;
    const nextIndex = Math.min(currentPhotos.length - 1, previousIndex + 1);
    currentIndexRef.current = nextIndex;
    setCurrentIndex(nextIndex);

    return {
      message:
        nextIndex === previousIndex
          ? `Der letzte Beitrag „${currentPhotos[nextIndex].title}“ wird bereits angezeigt.`
          : `Der nächste Beitrag „${currentPhotos[nextIndex].title}“ wird jetzt angezeigt.`,
      state: photoState(nextIndex),
    };
  }, [photoState]);

  const nextMessagePart = useCallback(() => {
    if (textPage < pageCount - 1) {
      if (paper) reading.next?.();
      else setTextPage(page => page + 1);
      return { message: 'Nächste Textseite.' };
    }
    return showNextPhoto();
  }, [pageCount, paper, reading, showNextPhoto, textPage]);
  const previousMessagePart = useCallback(() => {
    if (textPage > 0) {
      if (paper) reading.previous?.();
      else setTextPage(page => page - 1);
      return { message: 'Vorherige Textseite.' };
    }
    return showPreviousPhoto();
  }, [paper, reading, showPreviousPhoto, textPage]);

  const showNextSlide = useCallback(() => {
    const currentPhotos = photosRef.current;
    if (currentPhotos.length < 2) return;
    const nextIndex = (currentIndexRef.current + 1) % currentPhotos.length;
    currentIndexRef.current = nextIndex;
    setCurrentIndex(nextIndex);
  }, []);

  const showPhotoNumber = useCallback(
    ({ number }: Record<string, unknown>) => {
      const nextIndex = Number(number) - 1;
      const currentPhotos = photosRef.current;
      if (
        !Number.isInteger(nextIndex) ||
        nextIndex < 0 ||
        nextIndex >= currentPhotos.length
      ) {
        return {
          ok: false as const,
          error: {
            code: "not_found",
            message: `Nenne bitte eine Beitragsnummer zwischen 1 und ${currentPhotos.length}.`,
          },
        };
      }
      currentIndexRef.current = nextIndex;
      setCurrentIndex(nextIndex);
      return {
        message: `Beitrag ${nextIndex + 1} „${currentPhotos[nextIndex].title}“ wird jetzt angezeigt.`,
        state: photoState(nextIndex),
      };
    },
    [photoState],
  );

  const retryGallery = useCallback(() => {
    setGalleryStatus(photosRef.current.length ? "refreshing" : "loading");
    setRefreshVersion(version => version + 1);
    return { message: "Das Fotoalbum wird erneut geladen." };
  }, []);

  const showSections = Boolean((slideshow || openMap || openBooks) && !recording && !isPlaying && !family.active);
  useRegisterActiveAppControls({
    id: "photos",
    label: "Fotoalbum",
    next: nextMessagePart,
    previous: previousMessagePart,
    next_page: () => textPage < pageCount - 1 ? nextMessagePart() : { message: "Letzte Textseite." },
    previous_page: () => textPage > 0 ? previousMessagePart() : { message: "Erste Textseite." },
    actions: [
      ...(slideshow && showSections && !quiet ? [{ id: "toggle_slides", description: paused ? "Diashow fortsetzen." : "Diashow pausieren.",
        execute: () => { setPaused(!paused); return { message: paused ? "Diashow läuft." : "Diashow pausiert." }; } }] : []),
      ...(openMap && showSections ? [{ id: "open_memories", description: "Öffnet die Landkarte mit Erinnerungen.",
        execute: () => { openMap(); return { message: "Erinnerungen geöffnet." }; } }] : []),
      ...(openBooks && showSections ? [{ id: "open_audiobooks", description: "Öffnet das Hörbuchregal.",
        execute: () => { openBooks(); return { message: "Hörbücher geöffnet." }; } }] : []),
      ...(image ? [{ id: "reply_heart", description: liked ? "Nimmt das Herz zurück." : "Sendet ein Herz zum Foto.", execute: heart }] : []),
      ...(image && family.available ? [{ id: "show_in_call", description: "Zeigt das Foto im Anruf.", execute: showPhoto }] : []),
      ...(canSave ? [{
        id: "save_photo_offline",
        description: saved ? "Entfernt die lokale Kopie des Fotos." : "Speichert das Foto für die Nutzung ohne Internet.",
        execute: toggleSaved,
      }] : []),
      ...(isVideo ? [
        {
          id: "toggle_video",
          description: "Spielt das Video im Fotoalbum ab oder pausiert es.",
          endAssistantSession: true,
          execute: toggleVideo,
        },
        {
          id: "seek_backward",
          description: "Spult das Video zehn Sekunden zurück.",
          execute: () => { seekVideo(-10); return { message: "Zehn Sekunden zurückgespult." }; },
        },
        {
          id: "seek_forward",
          description: "Spult das Video zehn Sekunden vor.",
          execute: () => { seekVideo(10); return { message: "Zehn Sekunden vorgespult." }; },
        },
      ] : []),
      ...(galleryStatus === "error" ? [{
        id: "retry",
        description: "Lädt das Fotoalbum nach einem Fehler erneut.",
        execute: retryGallery,
      }] : []),
      ...(currentPhoto?.contentType.startsWith('audio/') ? [{
        id: 'toggle_voice_message',
        description: 'Spielt die aktuelle Sprachnachricht ab oder pausiert sie.',
        endAssistantSession: true,
        parameters: { type: 'object' as const, properties: {}, required: [], additionalProperties: false as const },
        parseArguments: (args: Record<string, unknown>) => {
          if (Object.keys(args).length) throw new Error('Keine Parameter erlaubt.');
          return {};
        },
        execute: toggleAudio,
      }] : []),
      {
        id: "show_photo",
        description: "Zeigt einen Beitrag anhand seiner sichtbaren Nummer.",
        parameters: {
          type: "object",
          properties: {
            number: {
              type: "integer",
              minimum: 1,
              description: "Die sichtbare Beitragsnummer, beginnend bei 1.",
            },
          },
          required: ["number"],
          additionalProperties: false,
        },
        parseArguments: (args) => {
          if (typeof args.number !== "number" || !Number.isInteger(args.number)) {
            throw new Error("Die Beitragsnummer muss eine ganze Zahl sein.");
          }
          return { number: args.number };
        },
        execute: showPhotoNumber,
      },
    ],
    getState: photoState,
    getNavigation: () => {
      const currentPhotos = photosRef.current;
      const index = currentIndexRef.current;
      return {
        kind: "item",
        pageCurrent: pageCount ? textPage + 1 : null,
        pageTotal: pageCount || null,
        hasPreviousPage: textPage > 0,
        hasNextPage: textPage < pageCount - 1,
        current: currentPhotos[index] ? index + 1 : null,
        total: currentPhotos.length || null,
        currentLabel: currentPhotos[index]?.title || null,
        previousLabel: currentPhotos[index - 1]?.title || null,
        nextLabel: currentPhotos[index + 1]?.title || null,
        hasPrevious: index > 0 || textPage > 0,
        hasNext: index < currentPhotos.length - 1 || textPage < pageCount - 1,
      };
    },
  });

  useEffect(() => {
    if (!deviceCredential) return;
    const refresh = () => setRefreshVersion((current) => current + 1);
    window.addEventListener("online", refresh);
    window.addEventListener(COMPANION_PHOTOS_REFRESH_EVENT, refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener(COMPANION_PHOTOS_REFRESH_EVENT, refresh);
    };
  }, [deviceCredential]);

  useEffect(() => {
    if (!deviceCredential) return;
    const interval = window.setInterval(
      () => setRefreshVersion((current) => current + 1),
      60_000,
    );
    return () => window.clearInterval(interval);
  }, [deviceCredential]);

  useEffect(() => {
    if (!deviceCredential) return;
    let active = true;
    const controller = new AbortController();
    setGalleryStatus(photosRef.current.length > 0 ? "refreshing" : "loading");

    void loadDeviceMailbox(deviceCredential, controller.signal, photosRef.current, undefined,
      deviceSettings?.books?.flatMap(book => book.chapters), album ? entry => entry.kind === "media" && !!entry.contentType?.startsWith("image/") && album.photoIds.includes(entry.id) : undefined)
      .then((nextPhotos) => {
        if (slideshow) nextPhotos.sort((left, right) => (left.galleryPosition ?? Number.MAX_SAFE_INTEGER) - (right.galleryPosition ?? Number.MAX_SAFE_INTEGER));
        if (!active) {
          const retained = new Set(remoteObjectUrlsRef.current.map(photo => photo.src));
          revokeCompanionPhotoUrls(nextPhotos.filter(photo => !retained.has(photo.src)));
          return;
        }
        const previousObjectUrls = remoteObjectUrlsRef.current;
        remoteObjectUrlsRef.current = nextPhotos;
        replacePhotos(album ? albumOrder(nextPhotos, album) : nextPhotos.length ? nextPhotos : BUILT_IN_POSTS);
        setWaitingForWifi(false);
        setGalleryStatus(album && !nextPhotos.length ? "empty" : "ready");
        const retained = new Set(nextPhotos.map(photo => photo.src));
        revokeCompanionPhotoUrls(previousObjectUrls.filter(photo => !retained.has(photo.src)));
      })
      .catch(async (error: unknown) => {
        if (!active || isAbortError(error)) return;
        const scope = offlinePatient();
        if (accessDenied(error) || (!scope && error instanceof TypeError)) {
          revokeCompanionPhotoUrls(remoteObjectUrlsRef.current);
          remoteObjectUrlsRef.current = [];
          replacePhotos([]);
        }
        if (scope && !photosRef.current.length && error instanceof TypeError) {
          const offline = await loadSavedPhotos(scope).catch(() => []);
          if (!active || scope !== offlinePatient()) {
            revokeCompanionPhotoUrls(offline);
            return;
          }
          if (offline.length) {
            remoteObjectUrlsRef.current = offline;
            replacePhotos(albumOrder(offline, album));
          }
        }
        setWaitingForWifi(error instanceof Error && error.message === "waiting-for-wifi");
        setGalleryStatus("error");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [album, slideshow, deviceCredential, refreshVersion, replacePhotos, deviceSettings?.books]);

  useEffect(
    () => () => {
      revokeCompanionPhotoUrls(remoteObjectUrlsRef.current);
      remoteObjectUrlsRef.current = [];
    },
    [],
  );

  useEffect(() => {
    if (
      !autoPlay ||
      !currentPhoto ||
      !currentPhoto.contentType.startsWith("image/") ||
      photos.length < 2
    ) {
      return;
    }
    const timeout = window.setTimeout(
      showNextSlide,
      slideDurationSeconds * 1_000,
    );
    return () => window.clearTimeout(timeout);
  }, [
    autoPlay,
    currentPhoto,
    photos.length,
    showNextSlide,
    slideDurationSeconds,
  ]);

  return (
    <section className={styles.photosApp} aria-label="Fotoalbum">
      {showSections ? <div className={styles.albumSections}>
        {!isVideo && <ReturnButton inline onReturn={onReturn} />}
        {slideshow && !quiet && <AccessibleButton onClick={() => setPaused(value => !value)}>
          {paused ? "Diashow fortsetzen" : "Diashow pausieren"}
        </AccessibleButton>}
        {openBooks && <AccessibleButton onClick={openBooks}>Hörbücher</AccessibleButton>}
        {openMap && <AccessibleButton onClick={openMap}>Erinnerungen</AccessibleButton>}
      </div> : !isVideo && <ReturnButton onReturn={onReturn} />}
      {currentPhoto ? (
        <figure
          className={styles.photoFigure}
          aria-busy={galleryStatus === "refreshing" || undefined}
        >
          <div className={styles.photoFrame}>
            {paper ? (
              <PaperPage readingRef={reading.ref} text={currentPhoto.text} photo={paper.photo} />
            ) : currentPhoto.text ? (
              <div className={styles.messageText}>
                <p>{messagePages[textPage] || messagePages[0]}</p>

              </div>
            ) : currentPhoto.contentType.startsWith('audio/') ? (
              <div className={styles.voiceMessage}>
                <p>Sprachnachricht</p>
                <audio key={currentPhoto.src} ref={audioRef} src={currentPhoto.src} preload="metadata"
                  onPlay={() => { setIsPlaying(true); acknowledgeOpened(); }}
                  onPause={() => setIsPlaying(false)} onEnded={() => setIsPlaying(false)}
                  onError={() => setMediaError('Die Sprachnachricht konnte nicht geladen werden.')} />
                <MediaTransportControls ariaLabel="Sprachnachricht" isPlaying={isPlaying} onToggle={() => void toggleAudio()} />
                {mediaError && <p role="alert">{t(mediaError)}</p>}
              </div>
            ) : currentPhoto.contentType.startsWith("video/") ? (
              <VideoPlayerControls
                key={currentPhoto.src}
                isPlaying={isPlaying}
                busy={!videoReady && !mediaError}
                error={t(mediaError)}
                onToggle={() => void toggleVideo()}
                onSeek={seekVideo}
                onReturn={onReturn}
              >
                <video
                  ref={videoRef}
                  src={currentPhoto.src}
                  poster={currentPhoto.greetingPoster}
                  autoPlay={autoPlay && !currentPhoto.greetingPoster}
                  loop={autoPlay && !currentPhoto.greetingPoster && photos.length === 1}
                  playsInline
                  preload="metadata"
                  aria-label={currentPhoto.alt}
                  onLoadedMetadata={() => setVideoReady(true)}
                  onPlay={acknowledgeOpened}
                  onPlaying={() => { setIsPlaying(true); setMediaError(""); }}
                  onPause={() => setIsPlaying(false)}
                  onWaiting={() => setIsPlaying(false)}
                  onError={() => {
                    setIsPlaying(false);
                    setMediaError("Das Video konnte nicht geladen werden. Tippe auf Abspielen, um es erneut zu versuchen.");
                  }}
                  onEnded={() => { setIsPlaying(false); if (autoPlay) showNextSlide(); }}
                />
              </VideoPlayerControls>
            ) : (
              <img
                key={currentPhoto.src}
                src={currentPhoto.src}
                alt={currentPhoto.alt}
                className={styles.photo}
                decoding="async"
                onLoad={acknowledgeOpened}
              />
            )}
            {image && (
              <div className={styles.photoReplies}>
                {!recording && <AccessibleButton busy={pendingHeart} aria-pressed={liked} onClick={() => void heart()}>
                  {waiting === true ? "♥ Herz zurücknehmen" : liked ? "♥ Herz gesendet" : "♡ Herz senden"}
                </AccessibleButton>}
                {waiting !== undefined && <span role="status">Die Änderung wird bei Verbindung gesendet.</span>}
                {heartError && <span role="alert">Bitte erneut versuchen.</span>}
                {family.available && <AccessibleButton onClick={() => void showPhoto()}>Im Anruf zeigen</AccessibleButton>}
                {family.available && family.notice && <span role="status">{family.notice}</span>}
                {!family.active && !quiet && <VoiceReply key={currentPhoto.id} photo={currentPhoto} onBusy={setRecording} />}
              </div>
            )}
            {canSave && !recording && !family.active && (
              <div className={styles.savePhoto}>
                <AccessibleButton busy={saving} aria-pressed={saved} onClick={() => void toggleSaved()}>
                  {saved ? "Lokale Kopie entfernen" : "Offline speichern"}
                </AccessibleButton>
                {saveError && <p role="alert">Speichern fehlgeschlagen. Bitte erneut versuchen.</p>}
              </div>
            )}
            {galleryStatus === "refreshing" ? (
              <p className={styles.photoNotice} role="status">
                Beiträge werden aktualisiert …
              </p>
            ) : null}
            {galleryStatus === "error" ? (
              <div className={styles.photoNotice} role="alert">
                <p>Neue Beiträge konnten nicht geladen werden.</p>
                <AccessibleButton onClick={retryGallery}>Erneut versuchen</AccessibleButton>
              </div>
            ) : null}
          </div>
        </figure>
      ) : (
        <ScreenState
          kind={galleryStatus === "error" ? "error" : galleryStatus === "empty" ? "empty" : "loading"}
          title={waitingForWifi ? "Große Beiträge warten auf WLAN." : galleryStatus === "error" ? "Das Fotoalbum konnte nicht geladen werden." : galleryStatus === "empty" ? "Noch keine Beiträge im Fotoalbum." : "Fotoalbum wird geladen …"}
          action={galleryStatus === "error" ? <AccessibleButton onClick={retryGallery}>Erneut versuchen</AccessibleButton> : undefined}
        />
      )}

      <ContentNavigation
        controllerEnabled={!isVideo && !currentPhoto?.contentType.startsWith("audio/")}
        ariaLabel="Fotoalbum"
        lastLabel={currentPhoto ? "Letzter Beitrag" : ""}
        onPrevious={previousMessagePart}
        onNext={nextMessagePart}
        previousDisabled={!hasPreviousPhoto && textPage === 0}
        nextDisabled={!hasNextPhoto && textPage >= pageCount - 1}
        previousAriaLabel="Vorheriger Beitrag"
        nextAriaLabel="Nächster Beitrag"
        statusTitle={currentPhoto?.description}
        status={
          paper ? (
            <span>Familienzeitung · Seite {paper.page} von {paper.total}
              {pageCount > 1 && ` · Teil ${textPage + 1} von ${pageCount}`}
            </span>
          ) : currentPhoto ? (
            <span>
              {autoPlay ? "Diashow" : currentMediaLabel}{" "}
              {currentIndex + 1} von {photos.length}
              {messagePages.length > 1 && ` · Seite ${textPage + 1} von ${messagePages.length}`}
            </span>
          ) : galleryStatus === "loading" || galleryStatus === "refreshing" ? (
            <strong>Beiträge werden geladen</strong>
          ) : (
            <strong>{galleryStatus === "error" ? "Laden fehlgeschlagen" : "Keine Beiträge"}</strong>
          )
        }
        statusAriaLabel={
          paper ? `Familienzeitung, Seite ${paper.page} von ${paper.total}, ${currentPhoto.title}` : currentPhoto
            ? `${autoPlay ? "Diashow, " : ""}${currentMediaLabel} ${currentIndex + 1} von ${photos.length}${currentPhoto.description ? `: ${currentPhoto.description}` : ""}`
            : undefined
        }
      />
    </section>
  );
}
