import { pairedDeviceHeaders } from "../../lib/devicePairing";
import { useDeviceText } from "@/components/DeviceAddress/context";
import { useAppTimeZone } from "@/lib/useAppTimeZone";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { QuietHoursContext } from "@/lib/useQuietHours";
import {
  IconCalendarWeek,
  IconLayoutGrid,
  IconMessage,
  IconQuestionMark,
  IconSunWind,
} from "@tabler/icons-react";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import { AppIcon, AccessibleButton } from "@/components/DeviceUI";
import { getDeviceCredential } from "@/lib/devicePairing";
import type { DeviceHomeScreenText } from "@/lib/devicePairing";
import { useGlobal } from "../Wrapper/GlobalProvider";
import {
  revokeCompanionPhotoUrls,
  type CompanionDisplayPhoto,
} from "../MainMenu/companionPhotos";
import { loadDevicePhotos } from "../MainMenu/devicePhotos";
import {
  homeScreenCalendarEntryWhen,
  homeScreenDateKey,
  nextHomeScreenCalendarEntry,
} from "./homeScreenCalendar";
import styles from "./idleScreen.module.scss";
import { DayReview } from "./DayReview";
import { reviewDate } from "@/lib/gallery";
import AlbumCard from "./AlbumCard";
import IntakeStatus from "../MedicationIntake/IntakeStatus";

const WEATHER_REFRESH_MS = 30 * 60 * 1000;
const FEATURED_PHOTO_CHANGE_MS = 15 * 1000;

type WeatherSummary = {
  temperatureC: number;
  description: string;
};

type IdleScreenProps = {
  onOpenMenu: () => void;
  onOpenPhotos: () => void;
};

type FeaturedItem =
  | { kind: "media"; media: CompanionDisplayPhoto }
  | { kind: "text"; text: DeviceHomeScreenText };

function useWeatherSummary(
  enabled: boolean,
  location: string | null | undefined,
): WeatherSummary | null {
  const [weather, setWeather] = useState<WeatherSummary | null>(null);

  useEffect(() => {
    const normalizedLocation = location?.trim();
    if (!enabled || !normalizedLocation) {
      setWeather(null);
      return;
    }
    setWeather(null);

    let disposed = false;
    let controller: AbortController | null = null;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        const params = new URLSearchParams({
          location: normalizedLocation,
          language: "de",
        });
        const response = await fetch(`/api/weather?${params}`, {
          headers: pairedDeviceHeaders(),
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const value = (await response.json()) as {
          main?: { temp?: unknown };
          weather?: Array<{ description?: unknown }>;
        };
        const temperature = value.main?.temp;
        if (typeof temperature !== "number" || !Number.isFinite(temperature)) {
          return;
        }
        if (!disposed) {
          setWeather({
            temperatureC: Math.round(temperature),
            description:
              typeof value.weather?.[0]?.description === "string"
                ? value.weather[0].description
                : "",
          });
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          // The start screen remains useful without weather data.
        }
      }
    };

    void load();
    const interval = window.setInterval(load, WEATHER_REFRESH_MS);
    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(interval);
    };
  }, [enabled, location]);

  return weather;
}

export default function IdleScreen({ onOpenMenu, onOpenPhotos }: IdleScreenProps) {
  const quiet = useContext(QuietHoursContext);
  const t = useDeviceText();
  const [dismissed, dismiss] = useState("");
  const [now, setNow] = useState(() => new Date());
  const { data: settings } = useGetDeviceSettingsQuery(undefined, {
    pollingInterval: 60_000,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const { globalInfo, intakeDisplay } = useGlobal();
  const { timeZone } = useAppTimeZone();
  const homeSettings = settings?.homeScreen || {
    showWeather: true,
    showNextCalendarEntry: true,
    announcement: null,
    photoPresentation: null,
  };
  const deviceCredential = useMemo(() => getDeviceCredential(), []);
  const [featuredPhotos, setFeaturedPhotos] = useState<
    readonly CompanionDisplayPhoto[]
  >([]);
  const [featuredPhotoIndex, setFeaturedPhotoIndex] = useState(0);
  const featuredPhotosRef = useRef<readonly CompanionDisplayPhoto[]>([]);
  const activePhotoPresentation =
    homeSettings.photoPresentation &&
    Date.parse(homeSettings.photoPresentation.expiresAt) > now.getTime()
      ? homeSettings.photoPresentation
      : null;
  const photoPresentationKey = activePhotoPresentation
    ? `${activePhotoPresentation.expiresAt}:${activePhotoPresentation.photoIds.join(",")}:${activePhotoPresentation.textIds.join(",")}`
    : null;
  const weather = useWeatherSummary(
    homeSettings.showWeather,
    settings?.weather.location,
  );

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();

    const clearFeaturedPhotos = () => {
      const previousPhotos = featuredPhotosRef.current;
      featuredPhotosRef.current = [];
      setFeaturedPhotos([]);
      setFeaturedPhotoIndex(0);
      revokeCompanionPhotoUrls(previousPhotos);
    };

    if (
      !photoPresentationKey ||
      !activePhotoPresentation ||
      !deviceCredential
    ) {
      clearFeaturedPhotos();
      return () => controller.abort();
    }

    const loadFeaturedPhotos = async () => {
      try {
        const loadedPhotos = await loadDevicePhotos(
              deviceCredential,
              controller.signal,
              activePhotoPresentation.photoIds,
            );
        if (disposed) {
          revokeCompanionPhotoUrls(loadedPhotos);
          return;
        }

        const photosById = new Map(
          loadedPhotos.map((photo) => [photo.id.toLowerCase(), photo]),
        );
        const selectedPhotos = activePhotoPresentation.photoIds.flatMap(
          (photoId) => {
            const photo = photosById.get(photoId.toLowerCase());
            return photo ? [photo] : [];
          },
        );
        const selectedIds = new Set(
          selectedPhotos.map((photo) => photo.id.toLowerCase()),
        );
        revokeCompanionPhotoUrls(
          loadedPhotos.filter(
            (photo) => !selectedIds.has(photo.id.toLowerCase()),
          ),
        );

        const previousPhotos = featuredPhotosRef.current;
        featuredPhotosRef.current = selectedPhotos;
        setFeaturedPhotos(selectedPhotos);
        setFeaturedPhotoIndex(0);
        revokeCompanionPhotoUrls(previousPhotos);
      } catch (error) {
        if (
          !disposed &&
          !(error instanceof DOMException && error.name === "AbortError")
        ) {
          clearFeaturedPhotos();
        }
      }
    };

    void loadFeaturedPhotos();
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [
    activePhotoPresentation,
    deviceCredential,
    photoPresentationKey,
  ]);

  useEffect(() => {
    return () => revokeCompanionPhotoUrls(featuredPhotosRef.current);
  }, []);

  const timeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("de-DE", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    [timeZone],
  );
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat("de-DE", {
        timeZone,
        weekday: "long",
        day: "2-digit",
        month: "long",
      }),
    [timeZone],
  );
  const nextEntry = useMemo(
    () =>
      homeSettings.showNextCalendarEntry
        ? nextHomeScreenCalendarEntry(
            settings?.calendar.entries || [],
            now,
            timeZone,
          )
        : null,
    [
      homeSettings.showNextCalendarEntry,
      now,
      settings?.calendar.entries,
      timeZone,
    ],
  );

  const pendingRoutine =
    globalInfo?.dailyRoutinePresentation === "home" &&
    typeof globalInfo.onAction === "function"
      ? globalInfo
      : null;
  const albumItem = pendingRoutine ? null : homeSettings.albumItem;
  const announcement = homeSettings.announcement;
  const focus = pendingRoutine
    ? {
        kind: "routine" as const,
        eyebrow:
          pendingRoutine.dailyRoutineKind === "check_in"
            ? "Offener Check-in"
            : "Offene Erinnerung",
        title:
          pendingRoutine.dailyRoutineKind === "check_in"
            ? t("Eine Frage wartet auf dich")
            : t("Eine Erinnerung wartet auf dich"),
        body:
          typeof pendingRoutine.dailyRoutineTitle === "string"
            ? pendingRoutine.dailyRoutineTitle
            : "Jetzt ansehen",
        actionLabel:
          pendingRoutine.dailyRoutineKind === "check_in"
            ? "Frage öffnen"
            : "Erinnerung öffnen",
        onAction: pendingRoutine.onAction,
      }
    : announcement
      ? {
          kind: "announcement" as const,
          eyebrow: "Aktueller Hinweis",
          title: announcement.title,
          body: announcement.body,
          actionLabel: null,
          onAction: null,
        }
      : nextEntry
        ? {
            kind: "calendar" as const,
            eyebrow: "Als Nächstes",
            title: nextEntry.title,
            body: [
              homeScreenCalendarEntryWhen(nextEntry, now, timeZone),
              nextEntry.location,
            ]
              .filter(Boolean)
              .join(" · "),
            actionLabel: null,
            onAction: null,
          }
        : null;

  const focusIcon =
    focus?.kind === "routine"
      ? IconQuestionMark
      : focus?.kind === "announcement"
        ? IconMessage
        : IconCalendarWeek;
  const featuredItems = useMemo<FeaturedItem[]>(() => {
    if (!activePhotoPresentation) return [];
    const availableTexts = new Map(
      (settings?.homeScreenTexts?.entries || []).map((entry) => [
        entry.id.toLowerCase(),
        entry,
      ]),
    );
    return [
      ...featuredPhotos.map(
        (media): FeaturedItem => ({ kind: "media", media }),
      ),
      ...activePhotoPresentation.textIds.flatMap((textId): FeaturedItem[] => {
        const text = availableTexts.get(textId.toLowerCase());
        return text ? [{ kind: "text", text }] : [];
      }),
    ];
  }, [
    activePhotoPresentation,
    featuredPhotos,
    settings?.homeScreenTexts?.entries,
  ]);
  const featuredItem = quiet ? null : featuredItems[featuredPhotoIndex] || null;
  const featuredMedia = featuredItem?.kind === "media" ? featuredItem.media : null;
  const featuredText = featuredItem?.kind === "text" ? featuredItem.text : null;

  useEffect(() => {
    if (featuredPhotoIndex < featuredItems.length) return;
    setFeaturedPhotoIndex(0);
  }, [featuredItems.length, featuredPhotoIndex]);

  useEffect(() => {
    if (
      quiet || featuredItems.length < 2 ||
      (featuredMedia && featuredMedia.contentType.startsWith("video/"))
    ) {
      return;
    }
    const timeout = window.setTimeout(
      () =>
        setFeaturedPhotoIndex(
          (currentIndex) => (currentIndex + 1) % featuredItems.length,
        ),
      FEATURED_PHOTO_CHANGE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [quiet, featuredItems.length, featuredMedia, featuredPhotoIndex]);

  const review = settings?.photoGallery?.review;
  const day = review && reviewDate(review, now, timeZone);
  const showReview = review && day && day !== dismissed && !quiet && !pendingRoutine && !intakeDisplay &&
    !globalInfo && !activePhotoPresentation && deviceCredential;
  const idle = (
    <main
      className={`${styles.idleScreen} ${focus || albumItem || intakeDisplay ? "" : styles.withoutFocus} ${
        featuredItem ? styles.withFeaturedPhoto : ""
      } ${featuredText ? styles.withFeaturedText : ""
      } ${intakeDisplay ? styles.withIntakeStatus : ""
      }`}
      aria-label="Startseite"
    >
      {featuredMedia ? (
        <figure className={styles.featuredPhoto}>
          {featuredMedia.contentType.startsWith("video/") ? (
            <video
              key={featuredMedia.src}
              src={featuredMedia.src}
              aria-label={featuredMedia.alt}
              autoPlay
              muted
              playsInline
              preload="auto"
              loop={featuredItems.length === 1}
              onEnded={() =>
                setFeaturedPhotoIndex(
                  (currentIndex) => (currentIndex + 1) % featuredItems.length,
                )
              }
            />
          ) : (
            <img src={featuredMedia.src} alt={featuredMedia.alt} />
          )}
          <figcaption>
            <span>{featuredMedia.title}</span>
            {featuredItems.length > 1 ? (
              <span>
                {featuredPhotoIndex + 1} / {featuredItems.length}
              </span>
            ) : null}
          </figcaption>
        </figure>
      ) : null}
      {featuredText ? (
        <article
          className={styles.featuredText}
          style={{
            backgroundColor: featuredText.backgroundColor,
            color: featuredText.textColor,
          }}
        >
          <p>{featuredText.text}</p>
          {featuredItems.length > 1 ? (
            <span className={styles.featuredTextPosition}>
              {featuredPhotoIndex + 1} / {featuredItems.length}
            </span>
          ) : null}
        </article>
      ) : null}
      <section className={styles.clockPanel}>
        <AccessibleButton
          type="button"
          kind="hidden"
          data-device-skip=""
          className={styles.clockButton}
          onClick={onOpenMenu}
          aria-label={`${timeFormatter.format(now)}, Hauptmenü öffnen`}
        >
          <time className={styles.time} dateTime={now.toISOString()}>
            {timeFormatter.format(now)}
          </time>
          <time
            className={styles.date}
            dateTime={homeScreenDateKey(now, timeZone)}
          >
            {dateFormatter.format(now)}
          </time>
        </AccessibleButton>
        {weather ? (
          <p className={styles.weather}>
            <AppIcon icon={IconSunWind} />
            <span>{weather.temperatureC} °C</span>
            {weather.description ? <span>· {weather.description}</span> : null}
          </p>
        ) : null}
        <AccessibleButton
          type="button"
          kind="hidden"
          data-device-default=""
          className={styles.menuButton}
          onClick={onOpenMenu}
        >
          <AppIcon icon={IconLayoutGrid} />
          Hauptmenü öffnen
        </AccessibleButton>
      </section>

      {intakeDisplay || albumItem || focus ? <aside className={styles.notificationArea} aria-label="Hinweise und Erinnerungen">
      {intakeDisplay ? <IntakeStatus state={intakeDisplay} timeZone={timeZone} className={styles.focusCard} /> : null}
      {albumItem ? (
        <AlbumCard item={albumItem} credential={deviceCredential}
          texts={settings?.homeScreenTexts?.entries || []} onOpen={onOpenPhotos} />
      ) : focus ? (
        <article className={`${styles.focusCard} ${styles[focus.kind]}`}>
          <span className={styles.focusIcon} aria-hidden="true">
            <AppIcon icon={focusIcon} />
          </span>
          <p className={styles.eyebrow}>{focus.eyebrow}</p>
          <h1>{focus.title}</h1>
          {focus.body ? <p className={styles.focusBody}>{focus.body}</p> : null}
          {focus.actionLabel && focus.onAction ? (
            <AccessibleButton
              type="button"
              intent="primary"
              className={styles.focusAction}
              onClick={() => focus.onAction?.()}
            >
              {focus.actionLabel}
            </AccessibleButton>
          ) : null}
        </article>
      ) : null}
      </aside> : null}
    </main>
  );
  return showReview ? (
    <DayReview key={day} review={review} day={day} timeZone={timeZone} credential={deviceCredential}
      entries={settings?.calendar.entries ?? []} onReturn={() => dismiss(day)} fallback={idle} />
  ) : idle;
}
