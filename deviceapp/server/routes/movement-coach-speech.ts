import type { Application, Request } from "express";
import { providerKey } from "../services/provider-keys.js";
import { config } from "../config.js";
import { asyncHandler, HttpError, readRequestText } from "../http-utils.js";

const DEVICE_KEY_PATTERN = /^avmk_[a-f0-9]{64}$/;
const SPEECH_MODELS = new Set(["gpt-4o-mini-tts", "tts-1", "tts-1-hd"]);
const SPEECH_VOICES = new Set([
  "marin",
  "cedar",
  "alloy",
  "ash",
  "coral",
  "echo",
  "fable",
  "onyx",
  "nova",
  "sage",
  "shimmer",
]);
const LEGACY_SPEECH_VOICES = new Set([
  "alloy",
  "ash",
  "coral",
  "echo",
  "fable",
  "onyx",
  "nova",
  "sage",
  "shimmer",
]);
const MAX_SPEECH_TEXT_LENGTH = 500;
const SETTINGS_CACHE_MS = 60_000;

type MovementCoachSettings = {
  speechEnabled: boolean;
  speechModel: "system" | "gpt-4o-mini-tts" | "tts-1" | "tts-1-hd";
  speechVoice:
    | "marin"
    | "cedar"
    | "alloy"
    | "ash"
    | "coral"
    | "echo"
    | "fable"
    | "onyx"
    | "nova"
    | "sage"
    | "shimmer";
  speakingSpeed: number;
};

type CachedSettings = {
  expiresAt: number;
  value: MovementCoachSettings;
};

const settingsCache = new Map<string, CachedSettings>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function deviceKey(request: Request): string {
  const value = request.get("x-device-key") || "";
  if (!DEVICE_KEY_PATTERN.test(value)) {
    throw new HttpError("Invalid device key", 401);
  }
  return value;
}

function memoDeviceUrl(): string {
  const baseUrl = config.memo.apiUrl.replace(/\/+$/, "");
  if (!baseUrl) throw new HttpError("MEMO_API_URL is not configured", 503);
  return `${baseUrl}/devices/me`;
}

function normalizedSettings(value: unknown): MovementCoachSettings {
  const settings = isRecord(value) ? value : {};
  const speechModel =
    typeof settings.speechModel === "string" &&
    SPEECH_MODELS.has(settings.speechModel)
      ? (settings.speechModel as MovementCoachSettings["speechModel"])
      : "system";
  const configuredVoice =
    typeof settings.speechVoice === "string" &&
    SPEECH_VOICES.has(settings.speechVoice)
      ? (settings.speechVoice as MovementCoachSettings["speechVoice"])
      : "marin";
  const speechVoice =
    (speechModel === "tts-1" || speechModel === "tts-1-hd") &&
    !LEGACY_SPEECH_VOICES.has(configuredVoice)
      ? "nova"
      : configuredVoice;
  const speakingSpeed = settings.speakingSpeed;
  return {
    speechEnabled: settings.speechEnabled !== false,
    speechModel,
    speechVoice,
    speakingSpeed:
      typeof speakingSpeed === "number" &&
      Number.isFinite(speakingSpeed) &&
      speakingSpeed >= 0.75 &&
      speakingSpeed <= 1.25
        ? speakingSpeed
        : 0.9,
  };
}

async function movementCoachSettings(
  request: Request
): Promise<MovementCoachSettings> {
  const key = deviceKey(request);
  const cached = settingsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  let upstream: globalThis.Response;
  try {
    upstream = await fetch(memoDeviceUrl(), {
      headers: {
        accept: "application/json",
        "x-device-key": key,
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error("Movement coach device validation failed", error);
    throw new HttpError("Pairing service is unavailable", 502);
  }
  if (!upstream.ok) {
    throw new HttpError(
      "Device credential was rejected",
      upstream.status === 401 || upstream.status === 403 ? upstream.status : 502
    );
  }

  const body = (await upstream.json()) as Record<string, unknown>;
  const settings = isRecord(body.settings)
    ? normalizedSettings(body.settings.movementCoach)
    : normalizedSettings(null);
  settingsCache.set(key, {
    expiresAt: Date.now() + SETTINGS_CACHE_MS,
    value: settings,
  });
  if (settingsCache.size > 32) {
    const oldestKey = settingsCache.keys().next().value;
    if (typeof oldestKey === "string") settingsCache.delete(oldestKey);
  }
  return settings;
}

function speakingStyle(speed: number): string {
  if (speed <= 0.8) return "Sprich langsam und lasse kurze Pausen.";
  if (speed < 1) return "Sprich leicht verlangsamt und mit lebendiger Betonung.";
  if (speed > 1) return "Sprich klar und etwas zügiger.";
  return "Sprich in natürlichem Tempo.";
}

export function movementCoachSpeechInstructions(speed: number): string {
  return [
    "Sprich auf Deutsch in einer warmen, motivierenden und begeisterten Stimme.",
    "Klinge wie ein aufmerksamer Bewegungstrainer: mit hörbarer Freude, einem Lächeln in der Stimme und lebendiger Betonung.",
    "Feiere jeden Erfolg herzlich. Bleibe respektvoll und erwachsen, ohne zu rufen oder zu drängen.",
    "Sprich sehr deutlich und natürlich, damit ältere Menschen dich gut verstehen.",
    speakingStyle(speed),
    "Füge dem vorgegebenen Text nichts hinzu.",
  ].join(" ");
}

async function requestText(request: Request): Promise<string> {
  let body: unknown;
  try {
    body = JSON.parse(await readRequestText(request, 2_048));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError("Invalid JSON body", 400);
  }
  if (!isRecord(body) || Object.keys(body).some((key) => key !== "text")) {
    throw new HttpError("Invalid request body", 400);
  }
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_SPEECH_TEXT_LENGTH) {
    throw new HttpError("Invalid speech text", 400);
  }
  return text;
}

export function registerMovementCoachSpeechRoutes(app: Application): void {
  app.post(
    "/api/movement-coach/speech",
    asyncHandler(async (request, response) => {
      const apiKey = await providerKey("openai");
      if (!apiKey) {
        throw new HttpError("OpenAI speech is not configured", 503);
      }
      const [text, settings] = await Promise.all([
        requestText(request),
        movementCoachSettings(request),
      ]);
      if (!settings.speechEnabled || settings.speechModel === "system") {
        throw new HttpError(
          "OpenAI speech is not enabled for this device",
          409
        );
      }

      let upstream: globalThis.Response;
      try {
        upstream = await fetch("https://api.openai.com/v1/audio/speech", {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: settings.speechModel,
            voice: settings.speechVoice,
            input: text,
            speed: settings.speakingSpeed,
            ...(settings.speechModel === "gpt-4o-mini-tts"
              ? {
                  instructions: movementCoachSpeechInstructions(
                    settings.speakingSpeed
                  ),
                }
              : {}),
            response_format: "mp3",
          }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch (error) {
        console.error("OpenAI movement coach speech request failed", error);
        throw new HttpError("Speech service is unavailable", 502);
      }
      if (!upstream.ok) {
        console.error("OpenAI movement coach speech was rejected", {
          status: upstream.status,
        });
        throw new HttpError("Speech service is unavailable", 502);
      }

      const audio = Buffer.from(await upstream.arrayBuffer());
      response
        .status(200)
        .set({
          "cache-control": "private, max-age=86400",
          "content-type": "audio/mpeg",
          "content-length": String(audio.length),
        })
        .send(audio);
    })
  );

  app.all(/^\/api\/movement-coach\/speech$/, (_request, response) =>
    response.status(405).end()
  );
}

/** Validate pairing for other fixed device speech features, independent of coach preferences. */
export async function validatePairedSpeechDevice(request: Request): Promise<void> {
  await movementCoachSettings(request);
}
