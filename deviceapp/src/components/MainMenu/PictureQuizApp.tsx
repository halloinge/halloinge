import { useFamilyPhoto } from "../VideoCall/useFamilyPhoto";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowRight,
  IconCheck,
  IconLibraryPhoto,
  IconRotateClockwise,
} from "@tabler/icons-react";
import { AppIcon } from "@/components/DeviceUI/AppIcon";
import { AccessibleButton, ContentNavigation, ReturnButton } from "@/components/DeviceUI";
import { COMPANION_PHOTOS_REFRESH_EVENT } from "@/components/CompanionBridge/events";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import { getDeviceCredential } from "@/lib/devicePairing";
import { pictureQuizEntriesFromSnapshot } from "@/lib/pictureQuiz";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import {
  revokeCompanionPhotoUrls,
  type CompanionDisplayPhoto,
} from "./companionPhotos";
import { loadDevicePhotos } from "./devicePhotos";
import styles from "./pictureQuizApp.module.scss";

type QuizPhase = "intro" | "question" | "answer" | "complete";
type PhotoStatus = "loading" | "ready" | "empty" | "error";

function isAbortError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "name" in error &&
      error.name === "AbortError",
  );
}

export default function PictureQuizApp({ onReturn }: { onReturn: () => void }) {
  const t = useDeviceText();
  const family = useFamilyPhoto();
  const [sharedCall, setSharedCall] = useState<string | null>(null);
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const configuredEntries = useMemo(
    () => pictureQuizEntriesFromSnapshot(deviceSettings?.pictureQuiz?.entries),
    [deviceSettings?.pictureQuiz?.entries],
  );
  const deviceCredential = useMemo(() => getDeviceCredential(), []);
  const [photos, setPhotos] = useState<readonly CompanionDisplayPhoto[]>([]);
  const [photoStatus, setPhotoStatus] = useState<PhotoStatus>("loading");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const remoteObjectUrlsRef = useRef<readonly CompanionDisplayPhoto[]>([]);
  const [phase, setPhase] = useState<QuizPhase>("intro");
  const phaseRef = useRef<QuizPhase>("intro");
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentIndexRef = useRef(0);

  const cards = useMemo(() => {
    const photosById = new Map(photos.map((photo) => [photo.id, photo]));
    return configuredEntries.flatMap((entry) => {
      const photo = photosById.get(entry.photoId);
      return photo ? [{ entry, photo }] : [];
    });
  }, [configuredEntries, photos]);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const currentCard = cards[currentIndex] || cards[0];

  const { close } = family;
  const sharing = Boolean(sharedCall && sharedCall === family.active && family.available);
  useEffect(() => {
    if (!family.active || phase === "intro" || phase === "complete") {
      setSharedCall(null);
      if (sharedCall) close();
    }
  }, [phase, family.active, close, sharedCall]);
  const { show } = family;
  useEffect(() => {
    if (!sharing || !currentCard || (phase !== "question" && phase !== "answer")) return;
    void show(currentCard.photo.src, currentCard.entry.question, phase === "answer" ? currentCard.entry.answer : "");
  }, [sharing, currentCard, phase, show]);

  const setQuizPhase = useCallback((nextPhase: QuizPhase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  const setQuizIndex = useCallback((nextIndex: number) => {
    const bounded = Math.max(
      0,
      Math.min(nextIndex, Math.max(0, cardsRef.current.length - 1)),
    );
    currentIndexRef.current = bounded;
    setCurrentIndex(bounded);
  }, []);

  useEffect(() => {
    if (currentIndex < cards.length) return;
    setQuizIndex(0);
    setQuizPhase("intro");
  }, [cards.length, currentIndex, setQuizIndex, setQuizPhase]);

  useEffect(() => {
    if (!deviceCredential) {
      setPhotoStatus("empty");
      return;
    }
    const refresh = () => setRefreshVersion((current) => current + 1);
    window.addEventListener(COMPANION_PHOTOS_REFRESH_EVENT, refresh);
    return () =>
      window.removeEventListener(COMPANION_PHOTOS_REFRESH_EVENT, refresh);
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
    setPhotoStatus("loading");

    void loadDevicePhotos(deviceCredential, controller.signal, configuredEntries.map(entry => entry.photoId))
      .then((nextPhotos) => {
        if (!active) {
          revokeCompanionPhotoUrls(nextPhotos);
          return;
        }
        const imagePhotos = nextPhotos.filter((photo) =>
          photo.contentType.startsWith("image/"),
        );
        revokeCompanionPhotoUrls(
          nextPhotos.filter((photo) => !photo.contentType.startsWith("image/")),
        );
        const previousObjectUrls = remoteObjectUrlsRef.current;
        remoteObjectUrlsRef.current = imagePhotos;
        setPhotos(imagePhotos);
        setPhotoStatus(imagePhotos.length ? "ready" : "empty");
        revokeCompanionPhotoUrls(previousObjectUrls);
      })
      .catch((error: unknown) => {
        if (!active || isAbortError(error)) return;
        setPhotoStatus("error");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [deviceCredential, refreshVersion, configuredEntries]);

  useEffect(
    () => () => {
      revokeCompanionPhotoUrls(remoteObjectUrlsRef.current);
      remoteObjectUrlsRef.current = [];
    },
    [],
  );

  const quizState = useCallback(() => {
    const currentCards = cardsRef.current;
    const card = currentCards[currentIndexRef.current];
    return {
      phase: phaseRef.current,
      questionNumber: card ? currentIndexRef.current + 1 : 0,
      questionCount: currentCards.length,
      question: card?.entry.question || null,
      answer: phaseRef.current === "answer" ? card?.entry.answer || null : null,
      hasPrevious: currentIndexRef.current > 0,
      hasNext: currentIndexRef.current < currentCards.length - 1,
    };
  }, []);

  const startQuiz = useCallback(() => {
    setQuizIndex(0);
    setQuizPhase("question");
    return { message: "Das persönliche Bilderquiz wurde gestartet.", state: quizState() };
  }, [quizState, setQuizIndex, setQuizPhase]);

  const startTogether = () => {
    setSharedCall(family.active);
    return startQuiz();
  };

  const revealAnswer = useCallback(() => {
    setQuizPhase("answer");
    return { message: "Die Auflösung wird jetzt angezeigt.", state: quizState() };
  }, [quizState, setQuizPhase]);

  const showNext = useCallback(() => {
    if (phaseRef.current === "intro" || phaseRef.current === "complete") {
      return startQuiz();
    }
    if (phaseRef.current === "question") return revealAnswer();
    if (currentIndexRef.current >= cardsRef.current.length - 1) {
      setQuizPhase("complete");
      return { message: "Das Bilderquiz ist abgeschlossen.", state: quizState() };
    }
    setQuizIndex(currentIndexRef.current + 1);
    setQuizPhase("question");
    return { message: "Die nächste Quizfrage wird angezeigt.", state: quizState() };
  }, [quizState, revealAnswer, setQuizIndex, setQuizPhase, startQuiz]);

  const showPrevious = useCallback(() => {
    if (phaseRef.current === "answer") {
      setQuizPhase("question");
      return { message: "Die Auflösung ist wieder verdeckt.", state: quizState() };
    }
    if (phaseRef.current === "complete") {
      setQuizIndex(cardsRef.current.length - 1);
      setQuizPhase("answer");
      return { message: "Die letzte Auflösung wird wieder angezeigt.", state: quizState() };
    }
    if (currentIndexRef.current <= 0) {
      return { message: "Die erste Frage wird bereits angezeigt.", state: quizState() };
    }
    setQuizIndex(currentIndexRef.current - 1);
    setQuizPhase("question");
    return { message: "Die vorherige Quizfrage wird angezeigt.", state: quizState() };
  }, [quizState, setQuizIndex, setQuizPhase]);

  useRegisterActiveAppControls({
    id: "picture_quiz",
    label: "Persönliches Bilderquiz",
    back: phase === "intro" ? undefined : () => {
      setQuizPhase("intro");
      return { message: "Der Start des Quiz wird angezeigt." };
    },
    next: showNext,
    previous: showPrevious,
    actions: [
      ...(family.available && phase === "intro" ? [{
        id: "start_shared_quiz",
        description: "Zeigt die ausgewählten Quizfotos und Fragen auch im Videoanruf.",
        execute: startTogether,
      }] : []),
      {
        id: "reveal_answer",
        description: "Zeigt die Auflösung der aktuellen Bilderquiz-Frage.",
        execute: revealAnswer,
      },
      {
        id: "restart",
        description: "Startet das persönliche Bilderquiz erneut.",
        execute: startQuiz,
      },
    ],
    getState: quizState,
    getNavigation: () => {
      const currentCards = cardsRef.current;
      const index = currentIndexRef.current;
      return {
        kind: "item",
        current: currentCards[index] ? index + 1 : null,
        total: currentCards.length || null,
        currentLabel: currentCards[index]?.entry.question || null,
        previousLabel: currentCards[index - 1]?.entry.question || null,
        nextLabel: currentCards[index + 1]?.entry.question || null,
        hasPrevious: index > 0,
        hasNext: index < currentCards.length - 1,
      };
    },
  });

  const back = phase === "intro" || !cards.length
    ? <ReturnButton onReturn={onReturn} />
    : <ReturnButton onReturn={() => setQuizPhase("intro")} ariaLabel="Zurück zum Quizstart" />;

  if (photoStatus === "loading") {
    return (
      <section className={styles.status} role="status">
        {back}
        <AppIcon icon={IconLibraryPhoto} />
        <h1>Persönliches Bilderquiz</h1>
        <p>Die persönlichen Fotos werden geladen …</p>
      </section>
    );
  }

  if (!configuredEntries.length) {
    return (
      <section className={styles.status}>
        {back}
        <AppIcon icon={IconLibraryPhoto} />
        <h1>Persönliches Bilderquiz</h1>
        <p>Im Companion sind noch keine Quizkarten eingerichtet.</p>
      </section>
    );
  }

  if (!cards.length) {
    return (
      <section className={styles.status} role={photoStatus === "error" ? "alert" : "status"}>
        {back}
        <AppIcon icon={IconLibraryPhoto} />
        <h1>Persönliches Bilderquiz</h1>
        <p>
          {photoStatus === "error"
            ? "Die persönlichen Fotos konnten gerade nicht geladen werden."
            : "Zu den Quizkarten sind keine Fotos verfügbar."}
        </p>
      </section>
    );
  }

  if (phase === "intro") {
    return (
      <section className={styles.intro}>
        {back}
        <span className={styles.heroIcon}><AppIcon icon={IconLibraryPhoto} /></span>
        <p className={styles.eyebrow}>Gemeinsam erinnern</p>
        <h1>Persönliches Bilderquiz</h1>
        <p className={styles.introCopy}>
          Entdecke {cards.length} persönliche {cards.length === 1 ? "Erinnerung" : "Erinnerungen"} – ganz ohne Zeitdruck.
        </p>
        <AccessibleButton
          type="button"
          intent="primary"
          role="enter"
          icon={<AppIcon icon={IconArrowRight} />}
          onClick={() => void startQuiz()}
        >
          Quiz starten
        </AccessibleButton>
        {family.available && <AccessibleButton onClick={startTogether}>Quiz im Anruf teilen</AccessibleButton>}
      </section>
    );
  }

  if (phase === "complete") {
    return (
      <section className={styles.complete}>
        {back}
        <span><AppIcon icon={IconCheck} /></span>
        <h1>{t("Schön, dass du mitgemacht hast!")}</h1>
        <p>Alle persönlichen Bilder wurden gemeinsam angesehen.</p>
        <AccessibleButton
          type="button"
          intent="primary"
          role="enter"
          icon={<AppIcon icon={IconRotateClockwise} />}
          onClick={() => void startQuiz()}
        >
          Noch einmal
        </AccessibleButton>
      </section>
    );
  }

  return (
    <section className={styles.quiz} aria-live="polite">
        {back}
      <main className={styles.card} data-phase={phase}>
        <div className={styles.photoFrame}>
          <img
            src={currentCard.photo.src}
            alt="Persönliches Foto für die aktuelle Quizfrage."
            className={styles.photo}
          />
        </div>
        <div className={styles.copy}>
          <p className={styles.questionLabel}>{t("Deine Frage")}</p>
          {sharing && <p role="status">{family.notice}</p>}
          <h1>{currentCard.entry.question}</h1>
          {phase === "answer" ? (
            <div className={styles.answer} role="status">
              <span>Auflösung</span>
              <strong>{currentCard.entry.answer}</strong>
              {currentCard.entry.conversationPrompt ? (
                <p>{currentCard.entry.conversationPrompt}</p>
              ) : null}
            </div>
          ) : (
            <p className={styles.encouragement}>{t("Nimm dir ruhig Zeit.")}</p>
          )}
        </div>
      </main>
      <ContentNavigation
        ariaLabel="Bilderquiz steuern"
        selectNext
        previousDisabled={phase === "question" && currentIndex === 0}
        onPrevious={showPrevious}
        onNext={showNext}
        nextLabel={phase === "question" ? "Antwort zeigen"
          : currentIndex === cards.length - 1 ? "Quiz abschließen" : "Weiter"}
        statusTitle={phase === "question" ? "Frage" : "Auflösung"}
        status={<span>{currentIndex + 1} von {cards.length}</span>}
      />
    </section>
  );
}
