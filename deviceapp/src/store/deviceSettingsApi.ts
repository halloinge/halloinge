import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import {
  getDeviceCredential,
  type DeviceNewsArticle,
  type DeviceNewsResponse,
  type DeviceNewsSource,
  type DeviceOfficialWarning,
  type DeviceOfficialWarningsResponse,
  type DeviceSettings,
} from "@/lib/devicePairing";
import { calendarEntriesFromSnapshot } from "@/lib/calendarEvents";
import { dailyRoutinesFromSnapshot } from "@/lib/dailyRoutines";
import {
  activationEntriesFromSnapshot,
  biographyEntriesFromSnapshot,
  movementEntriesFromSnapshot,
} from "@/lib/wellbeingContent";
import { pictureQuizEntriesFromSnapshot } from "@/lib/pictureQuiz";
import { providersFromSnapshot } from "@/lib/providers";
import { configuredControllerSettings } from "@/lib/controllerInput";
import { configuredDeviceUiSettings } from "@/lib/deviceUi";
import { audiobooks } from "@/lib/audiobooks";
import { albumList, reviewSchema } from "@/lib/gallery";
import { quietHoursSchema } from "@/lib/quietHours";
import { configuredMovementCoachSpeechSettings } from "@/lib/movementCoachSpeechSettings";
import {
  configuredVoiceAssistantRealtimeModel,
  configuredVoiceAssistantTranscriptionHints,
  configuredVoiceAssistantTranscriptionModel,
} from "@/lib/voiceAssistantSettings";

import { configuredMainMenuIconStyle, configuredMainMenuItems } from "@/components/MainMenu/mainMenuApps";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export type PairedDeviceIdentity = {
  id: string;
  deviceId: string;
  organizationId: string;
  patientId: string | null;
};

const WARNING_SEVERITIES = new Set(["Minor", "Moderate", "Severe", "Extreme"]);
const WARNING_MESSAGE_TYPES = new Set(["Alert", "Update", "Cancel"]);
const NEWS_SOURCE_IDS = new Set([
  "tagesschau",
  "deutschlandfunk",
  "nachrichtenleicht",
  "mdr-aktuell",
  "mdr-sachsen",
  "mdr-sachsen-anhalt",
  "br24",
]);

function validNewsSourceId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (NEWS_SOURCE_IDS.has(value) || /^custom-[a-f\d]{32}$/i.test(value))
  );
}

function validIsoDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

export function officialWarningsFromResponse(
  value: unknown
): DeviceOfficialWarningsResponse | null {
  if (
    !isRecord(value) ||
    typeof value.enabled !== "boolean" ||
    (value.locationName !== null && typeof value.locationName !== "string") ||
    !validIsoDate(value.updatedAt) ||
    value.source !== "Bundeswarnportal / Warn-App NINA" ||
    !Array.isArray(value.warnings)
  ) {
    return null;
  }

  const warnings = value.warnings.flatMap(
    (candidate): DeviceOfficialWarning[] => {
      if (
        !isRecord(candidate) ||
        typeof candidate.id !== "string" ||
        !candidate.id ||
        typeof candidate.headline !== "string" ||
        !candidate.headline ||
        typeof candidate.description !== "string" ||
        typeof candidate.instruction !== "string" ||
        typeof candidate.area !== "string" ||
        typeof candidate.sender !== "string" ||
        !validIsoDate(candidate.sentAt) ||
        (candidate.expiresAt !== null && !validIsoDate(candidate.expiresAt)) ||
        typeof candidate.severity !== "string" ||
        !WARNING_SEVERITIES.has(candidate.severity) ||
        typeof candidate.messageType !== "string" ||
        !WARNING_MESSAGE_TYPES.has(candidate.messageType)
      ) {
        return [];
      }
      return [candidate as DeviceOfficialWarning];
    }
  );

  return {
    enabled: value.enabled,
    locationName: value.locationName,
    updatedAt: new Date(value.updatedAt).toISOString(),
    source: "Bundeswarnportal / Warn-App NINA",
    warnings,
  };
}

function safeHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function newsFromResponse(value: unknown): DeviceNewsResponse | null {
  if (
    !isRecord(value) ||
    !validIsoDate(value.updatedAt) ||
    !Array.isArray(value.sources) ||
    !Array.isArray(value.articles) ||
    !Array.isArray(value.unavailableSourceIds)
  ) {
    return null;
  }

  const sources = value.sources.flatMap((candidate): DeviceNewsSource[] => {
    if (
      !isRecord(candidate) ||
      !validNewsSourceId(candidate.id) ||
      typeof candidate.name !== "string" ||
      !candidate.name.trim() ||
      typeof candidate.description !== "string" ||
      typeof candidate.color !== "string" ||
      !/^#[0-9A-F]{6}$/i.test(candidate.color)
    ) {
      return [];
    }
    return [candidate as DeviceNewsSource];
  });
  const sourceIds = new Set(sources.map(({ id }) => id));
  const articles = value.articles.flatMap((candidate): DeviceNewsArticle[] => {
    if (
      !isRecord(candidate) ||
      typeof candidate.id !== "string" ||
      !/^[a-f\d]{32}$/i.test(candidate.id) ||
      typeof candidate.sourceId !== "string" ||
      !sourceIds.has(candidate.sourceId) ||
      typeof candidate.sourceName !== "string" ||
      !candidate.sourceName.trim() ||
      typeof candidate.title !== "string" ||
      !candidate.title.trim() ||
      typeof candidate.summary !== "string" ||
      !candidate.summary.trim() ||
      (candidate.publishedAt !== null &&
        !validIsoDate(candidate.publishedAt)) ||
      !safeHttpsUrl(candidate.url)
    ) {
      return [];
    }
    return [{
      ...(candidate as DeviceNewsArticle),
      content: Array.isArray(candidate.content)
        ? candidate.content.filter((part): part is string => typeof part === "string" && Boolean(part.trim()))
        : undefined,
      imageUrl: safeHttpsUrl(candidate.imageUrl) ? candidate.imageUrl as string : undefined,
      contentKind: candidate.contentKind === "article" || candidate.contentKind === "feed"
        ? candidate.contentKind : "summary",
    }];
  });

  return {
    updatedAt: new Date(value.updatedAt).toISOString(),
    sources,
    articles,
    unavailableSourceIds: value.unavailableSourceIds.filter(
      (sourceId): sourceId is string =>
        typeof sourceId === "string" && sourceIds.has(sourceId)
    ),
  };
}

export function pairedDeviceIdentityFromResponse(
  value: unknown
): PairedDeviceIdentity | null {
  if (!isRecord(value)) return null;

  const { id, deviceId, organization, patient } = value;
  if (
    typeof id !== "string" ||
    !id ||
    typeof deviceId !== "string" ||
    !deviceId ||
    typeof organization !== "string" ||
    !organization ||
    (patient !== null && typeof patient !== "string")
  ) {
    return null;
  }

  return {
    id,
    deviceId,
    organizationId: organization,
    patientId: patient,
  };
}

/**
 * Accept a complete device-settings snapshot from REST or the companion
 * synchronization socket. The weather object is the one required part of a
 * DeviceSettings response and provides a small runtime guard before socket
 * data is written into the RTK Query cache.
 */
export function deviceSettingsFromSnapshot(
  value: unknown
): DeviceSettings | null {
  if (!isRecord(value) || !isRecord(value.weather)) return null;
  const location = value.weather.location;
  if (location !== null && typeof location !== "string") return null;

  const homeScreenValue = value.homeScreen;
  if (homeScreenValue !== undefined && !isRecord(homeScreenValue)) return null;
  const voiceAssistantValue = value.voiceAssistant;
  if (voiceAssistantValue !== undefined && !isRecord(voiceAssistantValue)) {
    return null;
  }
  const movementCoachValue = value.movementCoach;
  if (movementCoachValue !== undefined && !isRecord(movementCoachValue)) {
    return null;
  }
  const albumItemValue = isRecord(homeScreenValue) ? homeScreenValue.albumItem : undefined;
  if (albumItemValue != null && (!isRecord(albumItemValue) ||
    (albumItemValue.kind !== "media" && albumItemValue.kind !== "text") ||
    typeof albumItemValue.id !== "string" || !/^[a-f\d]{24}$/i.test(albumItemValue.id))) return null;
  const announcementValue = isRecord(homeScreenValue)
    ? homeScreenValue.announcement
    : null;
  const photoPresentationValue = isRecord(homeScreenValue)
    ? homeScreenValue.photoPresentation
    : null;
  const photoIds = isRecord(photoPresentationValue)
    ? photoPresentationValue.photoIds
    : [];
  const textIds = isRecord(photoPresentationValue)
    ? photoPresentationValue.textIds ?? []
    : [];
  if (
    announcementValue !== null &&
    announcementValue !== undefined &&
    (!isRecord(announcementValue) ||
      typeof announcementValue.title !== "string" ||
      !announcementValue.title.trim() ||
      typeof announcementValue.body !== "string")
  ) {
    return null;
  }
  if (
    isRecord(homeScreenValue) &&
    ((homeScreenValue.showWeather !== undefined &&
      typeof homeScreenValue.showWeather !== "boolean") ||
      (homeScreenValue.showNextCalendarEntry !== undefined &&
        typeof homeScreenValue.showNextCalendarEntry !== "boolean"))
  ) {
    return null;
  }
  if (
    photoPresentationValue !== null &&
    photoPresentationValue !== undefined &&
    (!isRecord(photoPresentationValue) ||
      !Array.isArray(photoIds) ||
      !Array.isArray(textIds) ||
      photoIds.length + textIds.length < 1 ||
      photoIds.length + textIds.length > 200 ||
      photoIds.some(
        (photoId) =>
          typeof photoId !== "string" || !/^[a-f\d]{24}$/i.test(photoId)
      ) ||
      textIds.some(
        (textId) => typeof textId !== "string" || !/^[a-f\d]{24}$/i.test(textId)
      ) ||
      new Set(photoIds.map((photoId) => String(photoId).toLowerCase())).size !==
        photoIds.length ||
      new Set(textIds.map((textId) => String(textId).toLowerCase())).size !==
        textIds.length ||
      !validIsoDate(photoPresentationValue.startedAt) ||
      !validIsoDate(photoPresentationValue.expiresAt) ||
      Date.parse(photoPresentationValue.startedAt) >=
        Date.parse(photoPresentationValue.expiresAt))
  ) {
    return null;
  }

  const homeScreenTextsValue = value.homeScreenTexts;
  if (
    homeScreenTextsValue !== undefined &&
    (!isRecord(homeScreenTextsValue) ||
      !Array.isArray(homeScreenTextsValue.entries))
  ) {
    return null;
  }
  const homeScreenTextEntries = isRecord(homeScreenTextsValue)
    ? homeScreenTextsValue.entries
    : [];
  if (
    !Array.isArray(homeScreenTextEntries) ||
    homeScreenTextEntries.some(
      (entry) =>
        !isRecord(entry) ||
        typeof entry.id !== "string" ||
        !/^[a-f\d]{24}$/i.test(entry.id) ||
        typeof entry.text !== "string" ||
        !entry.text.trim() ||
        entry.text.length > 1000 ||
        typeof entry.backgroundColor !== "string" ||
        !/^#[A-F\d]{6}$/i.test(entry.backgroundColor) ||
        typeof entry.textColor !== "string" ||
        !/^#[A-F\d]{6}$/i.test(entry.textColor)
    )
  ) {
    return null;
  }

  const books = audiobooks.safeParse(value.books);
  const photoGalleryValue = value.photoGallery;
  const albums = albumList.optional().safeParse(isRecord(photoGalleryValue) ? photoGalleryValue.albums : undefined);
  const review = reviewSchema.optional().safeParse(isRecord(photoGalleryValue) ? photoGalleryValue.review : undefined);
  if (!albums.success || !review.success) return null;
  const quietHours = quietHoursSchema.optional().safeParse(
    isRecord(photoGalleryValue) ? photoGalleryValue.quietHours : undefined,
  );
  if (!quietHours.success) return null;
  if (
    photoGalleryValue !== undefined &&
    (!isRecord(photoGalleryValue) ||
      typeof photoGalleryValue.autoPlay !== "boolean" ||
      typeof photoGalleryValue.slideDurationSeconds !== "number" ||
      !Number.isInteger(photoGalleryValue.slideDurationSeconds) ||
      photoGalleryValue.slideDurationSeconds < 3 ||
      photoGalleryValue.slideDurationSeconds > 120)
  ) {
    return null;
  }

  const calendarValue = value.calendar;
  if (
    calendarValue !== undefined &&
    (!isRecord(calendarValue) || !Array.isArray(calendarValue.entries))
  ) {
    return null;
  }

  const dailyRoutinesValue = value.dailyRoutines;
  if (
    dailyRoutinesValue !== undefined &&
    (!isRecord(dailyRoutinesValue) ||
      !Array.isArray(dailyRoutinesValue.entries))
  ) {
    return null;
  }

  const activationValue = value.activation;
  if (
    activationValue !== undefined &&
    (!isRecord(activationValue) || !Array.isArray(activationValue.entries))
  ) {
    return null;
  }
  const movementValue = value.movement;
  if (
    movementValue !== undefined &&
    (!isRecord(movementValue) || !Array.isArray(movementValue.entries))
  ) {
    return null;
  }
  const biographyValue = value.biography;
  if (
    biographyValue !== undefined &&
    (!isRecord(biographyValue) || !Array.isArray(biographyValue.entries))
  ) {
    return null;
  }
  const pictureQuizValue = value.pictureQuiz;
  if (
    pictureQuizValue !== undefined &&
    (!isRecord(pictureQuizValue) || !Array.isArray(pictureQuizValue.entries))
  ) {
    return null;
  }
  const providersValue = value.providers;
  if (
    providersValue !== undefined &&
    (!isRecord(providersValue) || !Array.isArray(providersValue.entries))
  ) {
    return null;
  }

  const clockValue = value.clock;
  if (clockValue !== undefined && !isRecord(clockValue)) return null;
  const rawTimeZone = isRecord(clockValue) ? clockValue.timeZone : undefined;
  if (rawTimeZone !== undefined && rawTimeZone !== null) {
    if (typeof rawTimeZone !== "string" || !rawTimeZone.trim()) return null;
    try {
      new Intl.DateTimeFormat("de-DE", {
        timeZone: rawTimeZone.trim(),
      }).format(new Date(0));
    } catch {
      return null;
    }
  }

  const officialWarningsValue = value.officialWarnings;
  if (
    officialWarningsValue !== undefined &&
    (!isRecord(officialWarningsValue) ||
      typeof officialWarningsValue.enabled !== "boolean" ||
      (officialWarningsValue.districtKey !== null &&
        (typeof officialWarningsValue.districtKey !== "string" ||
          !/^\d{5}$/.test(officialWarningsValue.districtKey))) ||
      (officialWarningsValue.locationName !== null &&
        typeof officialWarningsValue.locationName !== "string") ||
      typeof officialWarningsValue.minimumSeverity !== "string" ||
      !WARNING_SEVERITIES.has(officialWarningsValue.minimumSeverity))
  ) {
    return null;
  }

  return {
    ...value,
    ...(value.mainMenu !== undefined
      ? {
          mainMenu: {
            items: configuredMainMenuItems(isRecord(value.mainMenu) ? value.mainMenu.items : undefined),
            iconStyle: configuredMainMenuIconStyle(isRecord(value.mainMenu) ? value.mainMenu.iconStyle : undefined),
          },
        }
      : {}),
    ...(value.deviceUi !== undefined
      ? { deviceUi: configuredDeviceUiSettings(value.deviceUi) }
      : {}),
    ...(value.controller !== undefined
      ? { controller: configuredControllerSettings(value.controller) }
      : {}),
    ...(isRecord(voiceAssistantValue)
      ? {
          voiceAssistant: {
            ...voiceAssistantValue,
            showButton: voiceAssistantValue.showButton === true,
            realtimeModel: configuredVoiceAssistantRealtimeModel(
              voiceAssistantValue.realtimeModel,
            ),
            transcriptionModel: configuredVoiceAssistantTranscriptionModel(
              voiceAssistantValue.transcriptionModel,
            ),
            transcriptionHints: configuredVoiceAssistantTranscriptionHints(
              voiceAssistantValue.transcriptionHints,
            ),
          },
        }
      : {}),
    ...(isRecord(movementCoachValue)
      ? {
          movementCoach:
            configuredMovementCoachSpeechSettings(movementCoachValue),
        }
      : {}),
    ...(isRecord(clockValue)
      ? {
          clock: {
            ...(clockValue.displayMode === "digital" || clockValue.displayMode === "analog"
              ? { displayMode: clockValue.displayMode } : {}),
            ...(clockValue.textSize === "large" || clockValue.textSize === "extra-large"
              ? { textSize: clockValue.textSize } : {}),
            ...(typeof clockValue.showSeconds === "boolean" ? { showSeconds: clockValue.showSeconds } : {}),
            ...(typeof clockValue.showDate === "boolean" ? { showDate: clockValue.showDate } : {}),
            ...(typeof clockValue.showWeekday === "boolean" ? { showWeekday: clockValue.showWeekday } : {}),
            ...(clockValue.dateFormat === "long" || clockValue.dateFormat === "numeric"
              ? { dateFormat: clockValue.dateFormat } : {}),
            timeZone:
              typeof rawTimeZone === "string" ? rawTimeZone.trim() : null,
          },
        }
      : {}),
    weather: { location },
    ...(isRecord(officialWarningsValue)
      ? {
          officialWarnings: {
            enabled:
              officialWarningsValue.enabled === true &&
              typeof officialWarningsValue.districtKey === "string" &&
              typeof officialWarningsValue.locationName === "string",
            districtKey:
              typeof officialWarningsValue.districtKey === "string"
                ? officialWarningsValue.districtKey
                : null,
            locationName:
              typeof officialWarningsValue.locationName === "string"
                ? officialWarningsValue.locationName.trim()
                : null,
            minimumSeverity: officialWarningsValue.minimumSeverity,
          },
        }
      : {}),
    ...(isRecord(homeScreenValue)
      ? {
          homeScreen: {
            showWeather: homeScreenValue.showWeather !== false,
            showNextCalendarEntry:
              homeScreenValue.showNextCalendarEntry !== false,
            ...(isRecord(albumItemValue) ? { albumItem: {
              kind: albumItemValue.kind as "media" | "text",
              id: String(albumItemValue.id).toLowerCase(),
            } } : {}),
            announcement: isRecord(announcementValue)
              ? {
                  title: String(announcementValue.title).trim().slice(0, 120),
                  body: String(announcementValue.body).trim().slice(0, 320),
                }
              : null,
            photoPresentation: isRecord(photoPresentationValue)
              ? {
                  photoIds: (photoIds as string[]).map((photoId) =>
                    photoId.toLowerCase()
                  ),
                  textIds: (textIds as string[]).map((textId) =>
                    textId.toLowerCase()
                  ),
                  startedAt: new Date(
                    String(photoPresentationValue.startedAt)
                  ).toISOString(),
                  expiresAt: new Date(
                    String(photoPresentationValue.expiresAt)
                  ).toISOString(),
                }
              : null,
          },
        }
      : {}),
    ...(isRecord(homeScreenTextsValue)
      ? {
          homeScreenTexts: {
            entries: homeScreenTextEntries.map((entry) => {
              const normalizedEntry = entry as Record<string, unknown>;
              return {
                id: String(normalizedEntry.id).toLowerCase(),
                text: String(normalizedEntry.text).trim(),
                backgroundColor: String(
                  normalizedEntry.backgroundColor
                ).toUpperCase(),
                textColor: String(normalizedEntry.textColor).toUpperCase(),
              };
            }),
          },
        }
      : {}),
    ...(books.success && books.data.length ? { books: books.data } : {}),
    ...(isRecord(photoGalleryValue)
      ? {
          photoGallery: {
            ...(albums.data ? { albums: albums.data } : {}),
            ...(review.data ? { review: review.data } : {}),
            ...(quietHours.data ? { quietHours: quietHours.data } : {}),
            autoPlay: photoGalleryValue.autoPlay === true,
            slideDurationSeconds: Number(
              photoGalleryValue.slideDurationSeconds
            ),
          },
        }
      : {}),
    dailyRoutines: {
      entries: dailyRoutinesFromSnapshot(
        isRecord(dailyRoutinesValue) ? dailyRoutinesValue.entries : []
      ),
    },
    ...(isRecord(activationValue)
      ? {
          activation: {
            entries: activationEntriesFromSnapshot(activationValue.entries),
          },
        }
      : {}),
    ...(isRecord(movementValue)
      ? {
          movement: {
            entries: movementEntriesFromSnapshot(movementValue.entries),
          },
        }
      : {}),
    ...(isRecord(biographyValue)
      ? {
          biography: {
            entries: biographyEntriesFromSnapshot(biographyValue.entries),
          },
        }
      : {}),
    ...(isRecord(pictureQuizValue)
      ? {
          pictureQuiz: {
            entries: pictureQuizEntriesFromSnapshot(pictureQuizValue.entries),
          },
        }
      : {}),
    ...(isRecord(providersValue)
      ? {
          providers: {
            entries: providersFromSnapshot(providersValue.entries),
          },
        }
      : {}),
    calendar: {
      entries: calendarEntriesFromSnapshot(
        isRecord(calendarValue) ? calendarValue.entries : []
      ),
    },
  } as DeviceSettings;
}

export const deviceSettingsApi = createApi({
  reducerPath: "deviceSettingsApi",
  baseQuery: fetchBaseQuery({
    baseUrl: "/api/device-pairing",
    prepareHeaders: (headers) => {
      const credential = getDeviceCredential();
      if (credential) headers.set("x-device-key", credential.deviceApiKey);
      return headers;
    },
  }),
  tagTypes: ["DeviceIdentity", "DeviceSettings", "Marketplace"],
  endpoints: (builder) => ({
    getPairedDeviceIdentity: builder.query<PairedDeviceIdentity | null, void>({
      query: () => ({ url: "/me", cache: "no-store" }),
      transformResponse: pairedDeviceIdentityFromResponse,
      providesTags: ["DeviceIdentity"],
    }),
    getDeviceSettings: builder.query<DeviceSettings | null, void>({
      query: () => ({ url: "/me", cache: "no-store" }),
      transformResponse: (response: unknown) => {
        if (!isRecord(response)) return null;
        const settings = deviceSettingsFromSnapshot(response.settings);
        const identity = pairedDeviceIdentityFromResponse(response);
        return settings && identity ? { ...settings, assignedPatientId: identity.patientId } : null;
      },
      providesTags: ["DeviceSettings"],
    }),
    getOfficialWarnings: builder.query<
      DeviceOfficialWarningsResponse | null,
      string | undefined
    >({
      query: () => ({ url: "/official-warnings", cache: "no-store" }),
      transformResponse: officialWarningsFromResponse,
    }),
    getNews: builder.query<DeviceNewsResponse | null, void>({
      query: () => ({ url: "/news", cache: "no-store" }),
      transformResponse: newsFromResponse,
    }),
  }),
});

export const {
  useGetDeviceSettingsQuery,
  useGetNewsQuery,
  useGetOfficialWarningsQuery,
  useGetPairedDeviceIdentityQuery,
} = deviceSettingsApi;
