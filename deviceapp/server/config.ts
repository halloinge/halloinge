import { configuredAnalysisModel } from "./analysis-models.js";
import path from "node:path";
import {
  configuredRealtimeModel,
  DEFAULT_REALTIME_MODEL,
} from "./realtime-models.js";

function text(value: string | undefined): string {
  return value?.trim() ?? "";
}

function booleanValue(value: string | undefined, fallback: boolean): boolean {
  const normalized = text(value).toLowerCase();
  if (!normalized) return fallback;
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return fallback;
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(text(value), 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function sameSiteValue(value: string | undefined): "lax" | "strict" | "none" {
  const normalized = text(value).toLowerCase();
  return normalized === "strict" || normalized === "none" ? normalized : "lax";
}

function issuerUrl(domain: string): string {
  if (!domain) return "";
  const withProtocol = /^https?:\/\//i.test(domain)
    ? domain
    : `https://${domain}`;
  return withProtocol.replace(/\/+$/, "");
}

function publicValue(...names: string[]): string {
  for (const name of names) {
    const value = text(process.env[name]);
    if (value) return value;
  }
  return "";
}

function commaSeparatedValues(value: string | undefined): string[] {
  return text(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const nodeEnv = text(process.env.NODE_ENV) || "development";
const authMode =
  publicValue("AUTH_MODE", "NEXT_PUBLIC_AUTH_MODE", "VITE_AUTH_MODE") ||
  "memo-api-key";
if (!["memo-api-key", "oidc"].includes(authMode)) throw new Error("Unsupported AUTH_MODE");
const appBaseUrl = text(process.env.APP_BASE_URL);
const companionApiUrl = publicValue(
  "COMPANION_API_URL",
  "NEXT_PUBLIC_COMPANION_API_URL",
  "VITE_COMPANION_API_URL"
);
// A public companion origin is also a valid server-side companion origin. Keeping
// MEMO_API_URL as an override avoids requiring the same URL twice on a device.
const configMemoApiUrl = text(process.env.MEMO_API_URL) || companionApiUrl;
const oidcIssuerBaseUrl = issuerUrl(text(process.env.OIDC_ISSUER));
const oidcClientSecret = text(process.env.OIDC_CLIENT_SECRET);
const oidcClientAssertionSigningKey = text(
  process.env.OIDC_CLIENT_ASSERTION_SIGNING_KEY
);

export const config = {
  nodeEnv,
  isProduction: nodeEnv === "production",
  isDevelopment: nodeEnv === "development",
  port: positiveInteger(
    process.env.PORT,
    nodeEnv === "production" ? 3000 : 3203
  ),
  host: text(process.env.HOST) || "0.0.0.0",
  maxHeaderSize: positiveInteger(process.env.MAX_HEADER_SIZE, 65_536),
  trustProxy: positiveInteger(process.env.TRUST_PROXY_HOPS, 1),
  clientDistDirectory:
    text(process.env.CLIENT_DIST_DIR) || path.resolve(process.cwd(), "dist"),
  auth: {
    mode: authMode,
    isMemoApiKey: authMode === "memo-api-key",
    appBaseUrl,
    issuerBaseUrl: oidcIssuerBaseUrl,
    clientId: text(process.env.OIDC_CLIENT_ID),
    clientSecret: oidcClientSecret,
    secret: text(process.env.OIDC_SECRET),
    clientAssertionSigningKey: oidcClientAssertionSigningKey,
    clientAssertionSigningAlg: text(
      process.env.OIDC_CLIENT_ASSERTION_SIGNING_ALG
    ),
    audience: text(process.env.OIDC_AUDIENCE),
    roleClaim: text(process.env.OIDC_ROLE_CLAIM),
    cookie: {
      secure: process.env.OIDC_COOKIE_SECURE
        ? booleanValue(process.env.OIDC_COOKIE_SECURE, false)
        : appBaseUrl.startsWith("https://"),
      sameSite: sameSiteValue(process.env.OIDC_COOKIE_SAME_SITE),
      path: text(process.env.OIDC_COOKIE_PATH) || "/",
      domain: text(process.env.OIDC_COOKIE_DOMAIN),
      transient: booleanValue(process.env.OIDC_COOKIE_TRANSIENT, false),
    },
  },
  memo: {
    apiUrl: configMemoApiUrl,
    apiKey: text(process.env.MEMO_API_KEY),
  },
  openAi: {
    analysisModel: configuredAnalysisModel(
      process.env.OPENAI_ANALYSIS_MODEL,
      "gpt-5.4"
    ),
    packageModel: configuredAnalysisModel(
      process.env.OPENAI_PACKAGE_MODEL,
      "gpt-5.4"
    ),
    apiKey: text(process.env.OPENAI_API_KEY),
    realtimeModel: configuredRealtimeModel(
      text(process.env.OPENAI_REALTIME_MODEL),
      DEFAULT_REALTIME_MODEL,
    ),
    realtimeUrl:
      text(process.env.OPENAI_REALTIME_URL) ||
      "wss://api.openai.com/v1/realtime",
  },
  yoloUrl:
    publicValue("YOLO_URL", "NEXT_PUBLIC_YOLO_URL", "VITE_YOLO_URL") || "",
  providerSocketDirectory: text(process.env.OMAT_PROVIDER_SOCKET_DIR),
  openWeatherMapApiKey: text(process.env.OPENWEATHERMAP_API_KEY),
  paperlessPaper: {
    apiUrl:
      text(process.env.PAPERLESSPAPER_API_URL) ||
      "https://api.paperlesspaper.de/v1",
    paperId: text(process.env.PAPERLESSPAPER_PAPER_ID),
  },
  homeAssistant: {
    apiUrl: text(process.env.HOME_ASSISTANT_URL),
    accessToken: text(process.env.HOME_ASSISTANT_TOKEN),
    entityIds: commaSeparatedValues(process.env.HOME_ASSISTANT_ENTITIES),
  },
  desktopReleases: {
    githubToken: text(process.env.DESKTOP_RELEASE_GITHUB_TOKEN),
  },
  wifiControlEnabled: booleanValue(process.env.ENABLE_WIFI_CONTROL, true),
  testRecordingsDirectory:
    text(process.env.TEST_RECORDINGS_DIR) ||
    path.resolve(process.cwd(), ".local", "test-recordings"),
  runtimePublic: {
    authMode,
    memoWssUrl: publicValue("NEXT_PUBLIC_MEMO_WSS_URL", "VITE_MEMO_WSS_URL"),
    deviceId: publicValue("NEXT_PUBLIC_DEVICE_ID", "VITE_DEVICE_ID"),
    avatarMedikiDeviceId: publicValue(
      "AVATARMEDIKI_DEVICE_ID",
      "NEXT_PUBLIC_AVATARMEDIKI_DEVICE_ID",
      "VITE_AVATARMEDIKI_DEVICE_ID"
    ),
    calendarId: publicValue("NEXT_PUBLIC_CALENDAR_ID", "VITE_CALENDAR_ID"),
    webRtcIceServers: publicValue(
      "NEXT_PUBLIC_WEBRTC_ICE_SERVERS",
      "VITE_WEBRTC_ICE_SERVERS"
    ),
    // Locally, the same companion API URL is browser-reachable and lets the device
    // bypass its Express proxy. Hosted deployments must explicitly provide a
    // public companion URL rather than exposing a potentially internal URL.
    companionApiUrl:
      companionApiUrl || (nodeEnv === "development" ? configMemoApiUrl : ""),
    companionDeviceSocketUrl: publicValue(
      "COMPANION_DEVICE_SOCKET_URL",
      "NEXT_PUBLIC_COMPANION_DEVICE_SOCKET_URL",
      "VITE_COMPANION_DEVICE_SOCKET_URL"
    ),
    weatherLocation:
      publicValue("NEXT_PUBLIC_WEATHER_LOCATION", "VITE_WEATHER_LOCATION") ||
      "Leipzig",
  },
} as const;

export function hasOIDCConfiguration(): boolean {
  return Boolean(
    config.auth.issuerBaseUrl &&
      (!config.isProduction || config.auth.issuerBaseUrl.startsWith("https://")) &&
      config.auth.clientId &&
      config.auth.secret &&
      config.auth.appBaseUrl &&
      (config.auth.clientSecret || config.auth.clientAssertionSigningKey)
  );
}
