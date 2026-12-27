import {
  deviceCredentialVerificationFromStatus,
  type DeviceCredentialVerification,
} from "./deviceCredentialVerification";
import type {
  VoiceAssistantRealtimeModel,
  VoiceAssistantTranscriptionModel,
} from "./voiceAssistantSettings";

const CREDENTIAL_KEY = "avatarmediki.deviceCredential.v1";
const HARDWARE_ID_KEY = "avatarmediki.hardwareDeviceId.v1";

export type DeviceCredential = {
  deviceApiKey: string;
  deviceId: string;
  pairedAt: string;
};

export type PairingSession = {
  pairingId: string;
  pairingSecret: string;
  expiresAt: string;
};

export type DeviceCalendarEntry = {
  id: string;
  title: string;
  startAt: string;
  groupMeeting?: boolean;
  meetingCancelled?: boolean;
  meetingGuests?: string[];
  visitContactId?: string;
  visitRescheduled?: boolean;
  endAt?: string;
  allDay?: boolean;
  location?: string;
  notes?: string;
  color?: string;
  reminderMinutesBefore: number | null;
};

export type DeviceDailyRoutine = {
  id: string;
  kind: "check_in" | "routine";
  title: string;
  prompt: string;
  time: string;
  daysOfWeek: number[];
  enabled: boolean;
  responseOptions: Array<{ id: string; label: string }>;
  snoozeMinutes: number | null;
};

export type DeviceDailyRoutineResponse = {
  routineId: string;
  kind: DeviceDailyRoutine["kind"];
  title: string;
  prompt: string;
  occurrenceDate: string;
  scheduledTime: string;
  timeZone: string | null;
  response: { id: string; label: string };
  respondedAt: string;
};

export type DeviceHomeScreenSettings = {
  albumItem?: { kind: "media" | "text"; id: string } | null;
  showWeather: boolean;
  showNextCalendarEntry: boolean;
  announcement: {
    title: string;
    body: string;
  } | null;
  photoPresentation: {
    photoIds: string[];
    textIds: string[];
    startedAt: string;
    expiresAt: string;
  } | null;
};

export type DeviceHomeScreenText = {
  id: string;
  text: string;
  backgroundColor: string;
  textColor: string;
};

export type DevicePhotoGallerySettings = {
  albums?: import("./gallery").Album[];
  review?: import("./gallery").Review;
  quietHours?: import("./quietHours").QuietHours;
  autoPlay: boolean;
  slideDurationSeconds: number;
};

export type DeviceOfficialWarningSettings = {
  enabled: boolean;
  districtKey: string | null;
  locationName: string | null;
  minimumSeverity: "Minor" | "Moderate" | "Severe" | "Extreme";
};

export type DeviceOfficialWarning = {
  id: string;
  headline: string;
  description: string;
  instruction: string;
  area: string;
  sender: string;
  sentAt: string;
  expiresAt: string | null;
  severity: DeviceOfficialWarningSettings["minimumSeverity"];
  messageType: "Alert" | "Update" | "Cancel";
};

export type DeviceOfficialWarningsResponse = {
  enabled: boolean;
  locationName: string | null;
  updatedAt: string;
  source: "Bundeswarnportal / Warn-App NINA";
  warnings: DeviceOfficialWarning[];
};

export type DeviceNewsSource = {
  id: string;
  name: string;
  description: string;
  color: string;
};

export type DeviceNewsArticle = {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  summary: string;
  content?: string[];
  imageUrl?: string;
  contentKind?: "article" | "feed" | "summary";
  publishedAt: string | null;
  url: string;
};

export type DeviceNewsResponse = {
  updatedAt: string;
  sources: DeviceNewsSource[];
  articles: DeviceNewsArticle[];
  unavailableSourceIds: string[];
};

export type DeviceActivationEntry = {
  id: string;
  title: string;
  prompt: string;
  instructions: string[];
  durationMinutes: number;
  category: "thinking" | "perception" | "creative" | "everyday";
};

export type DeviceMovementEntry = {
  id: string;
  title: string;
  prompt: string;
  instructions: string[];
  durationMinutes: number;
  intensity: "very_gentle" | "gentle";
  seated: boolean;
  safetyNote: string;
};

export type DeviceBiographyEntry = {
  id: string;
  title: string;
  prompt: string;
  followUpPrompts: string[];
  durationMinutes: number;
  theme:
    | "childhood"
    | "family"
    | "work"
    | "places"
    | "music"
    | "traditions"
    | "other";
};

export type DevicePictureQuizEntry = {
  id: string;
  photoId: string;
  question: string;
  answer: string;
  conversationPrompt?: string;
};

export type DeviceProviderEntry = {
  id: string;
  name: string;
  category: string;
  color: string;
  openingHours: string;
  address?: string;
  notes?: string;
};

export type DeviceSettings = {
  assignedPatientId?: string | null;
  books?: import("./audiobooks").Audiobook[];
  mainMenu?: {
    iconStyle?: import("../components/MainMenu/mainMenuApps").MainMenuIconStyle;
    items: Array<{ appId: string; enabled: boolean }>;
  };
  homeScreen?: DeviceHomeScreenSettings;
  homeScreenTexts?: { entries: DeviceHomeScreenText[] };
  photoGallery?: DevicePhotoGallerySettings;
  deviceUi?: import("./deviceUi").DeviceUiSettings;
  controller?: import("./controllerInput").DeviceControllerSettings;
  voiceAssistant?: {
    showButton: boolean;
    voice: string;
    realtimeModel: VoiceAssistantRealtimeModel;
    transcriptionModel: VoiceAssistantTranscriptionModel;
    transcriptionHints: string;
    prompt: string;
    speakingSpeed: number;
  };
  movementCoach?: import("./movementCoachSpeechSettings").MovementCoachSpeechSettings;
  clock?: {
    displayMode?: "digital" | "analog";
    timeZone: string | null;
    textSize?: "large" | "extra-large";
    showSeconds?: boolean;
    showDate?: boolean;
    showWeekday?: boolean;
    dateFormat?: "long" | "numeric";
  };
  dailyRoutines: { entries: DeviceDailyRoutine[] };
  activation?: { entries: DeviceActivationEntry[] };
  movement?: { entries: DeviceMovementEntry[] };
  biography?: { entries: DeviceBiographyEntry[] };
  pictureQuiz?: { entries: DevicePictureQuizEntry[] };
  providers?: { entries: DeviceProviderEntry[] };
  weather: { location: string | null };
  officialWarnings?: DeviceOfficialWarningSettings;
  calendar: { entries: DeviceCalendarEntry[] };
  radio?: {
    stationIds: string[];
    stations?: Array<{
      id: string;
      name: string;
      description: string;
      logoSrc: string;
      streamUrl: string;
      countryCode?: string;
      country?: string;
      state?: string;
      tags?: string[];
    }>;
  };
  news?: {
    sourceIds: string[];
    sources: DeviceNewsSource[];
  };
  spotify?: {
    playlists: Array<{ playlistId: string; name: string }>;
  };
  youtube?: {
    playlists: Array<{ playlistId: string; name: string; latestFirst?: boolean }>;
  };
  call?: {
    twilioConfigured?: boolean;
    contacts: Array<{
      id: string;
      kind: "memo" | "phone";
      name: string;
      image?: string;
    }>;
  };
  photoHunt?: {
    taskId:
      | "red"
      | "soft"
      | "holiday"
      | "sound"
      | "blue"
      | "round"
      | "scent"
      | "wood"
      | "pattern"
      | "smile"
      | "favorite"
      | "keepsake";
    status: "ready" | "active" | "completed";
    selectedAt: string;
    completedAt?: string | null;
  } | null;
};

export function getDeviceCredential(): DeviceCredential | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(CREDENTIAL_KEY) || "null"
    ) as Partial<DeviceCredential> | null;
    return value?.deviceApiKey && value.deviceId && value.pairedAt
      ? (value as DeviceCredential)
      : null;
  } catch {
    return null;
  }
}

export function saveDeviceCredential(credential: DeviceCredential, hardwareId?: string): void {
  if (hardwareId) localStorage.setItem(HARDWARE_ID_KEY, hardwareId);
  localStorage.setItem(CREDENTIAL_KEY, JSON.stringify(credential));
}

export function clearDeviceCredential(): void {
  localStorage.removeItem(CREDENTIAL_KEY);
}

export function pairedDeviceHeaders(initial?: HeadersInit): Headers {
  const headers = new Headers(initial);
  const credential = getDeviceCredential();
  if (credential) {
    headers.set("x-device-key", credential.deviceApiKey);
  }
  return headers;
}

/**
 * Identifies this browser profile while it is paired as a Hallo Inge device.
 *
 * A deployment can be opened by several devices. Runtime configuration is
 * therefore deliberately not used as the pairing identity: it is shared by
 * every browser that opens the same deployment. Browser storage is isolated
 * per Chrome profile, persistent across restarts, and makes each installed
 * kiosk profile an independently pairable device.
 */
export function getHardwareDeviceId(): string {
  const stored = localStorage.getItem(HARDWARE_ID_KEY)?.trim();
  if (stored) return stored;
  const generated = `avatarmediki-${crypto.randomUUID()}`;
  localStorage.setItem(HARDWARE_ID_KEY, generated);
  return generated;
}

async function responseMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      message?: unknown;
      error?: unknown;
    };
    if (typeof body.message === "string") return body.message;
    if (typeof body.error === "string") return body.error;
  } catch {
    // The user-facing fallback below is more useful than a JSON parsing error.
  }
  return `Anfrage fehlgeschlagen (${response.status})`;
}

export async function startDevicePairing(): Promise<PairingSession> {
  const response = await fetch("/api/device-pairing/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      deviceId: getHardwareDeviceId(),
      name: "Hallo Inge",
    }),
  });
  if (!response.ok) throw new Error(await responseMessage(response));
  return (await response.json()) as PairingSession;
}

export async function exchangeDevicePairing(
  session: PairingSession
): Promise<DeviceCredential | null> {
  const response = await fetch(
    `/api/device-pairing/${encodeURIComponent(session.pairingId)}/exchange`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pairingSecret: session.pairingSecret }),
    }
  );
  if (response.status === 202) return null;
  if (!response.ok) throw new Error(await responseMessage(response));
  const body = (await response.json()) as {
    deviceApiKey: string;
    deviceId: string;
  };
  return { ...body, pairedAt: new Date().toISOString() };
}

export async function verifyDeviceCredential(
  credential: DeviceCredential
): Promise<DeviceCredentialVerification> {
  const response = await fetch("/api/device-pairing/me", {
    cache: "no-store",
    headers: { "x-device-key": credential.deviceApiKey },
  });
  // This minute-by-minute heartbeat needs only the status. Release the unread
  // JSON stream explicitly: Chromium can retain a shared-memory data pipe for
  // every abandoned response until garbage collection runs.
  await response.body?.cancel().catch(() => {
    // A body transport error must not override the received auth status.
  });
  return deviceCredentialVerificationFromStatus(response.status);
}

export async function updateDevicePhotoHunt(
  taskId:
    | "red"
    | "soft"
    | "holiday"
    | "sound"
    | "blue"
    | "round"
    | "scent"
    | "wood"
    | "pattern"
    | "smile"
    | "favorite"
    | "keepsake",
  status: "active" | "completed"
): Promise<void> {
  const credential = getDeviceCredential();
  if (!credential) return;

  const response = await fetch("/api/device-pairing/photo-hunt", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-device-key": credential.deviceApiKey,
    },
    body: JSON.stringify({ taskId, status }),
  });
  if (!response.ok) throw new Error(await responseMessage(response));
}

export async function submitDailyRoutineResponse(
  routineResponse: DeviceDailyRoutineResponse
): Promise<void> {
  const credential = getDeviceCredential();
  if (!credential) throw new Error("Das Gerät ist nicht gekoppelt.");

  const response = await fetch("/api/device-pairing/daily-routine-responses", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-device-key": credential.deviceApiKey,
    },
    body: JSON.stringify(routineResponse),
  });
  if (!response.ok) throw new Error(await responseMessage(response));
}

export function pairingQrValue(session: PairingSession): string {
  return JSON.stringify({
    pairingId: session.pairingId,
    pairingSecret: session.pairingSecret,
  });
}
