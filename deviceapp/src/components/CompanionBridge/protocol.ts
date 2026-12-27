import { validPuckConfig, type PuckConfig } from "../../lib/bluetoothControl";
import { parseGaitSettings, type GaitSettings } from "../GaitAssessment/gaitEngine";
import {
  isRealtimeVoice,
  type RealtimeVoice,
} from "../LiveMedicationAudioChat/voiceSettings";

export const COMPANION_COMMAND_TYPES = [
  "gait.open",
  "gait.prepare",
  "gait.start",
  "gait.stop",
  "gait.cancel",
  "gait.marker",
  "volume.set",
  "volume.mute",
  "brightness.set",
  "wifi.scan",
  "wifi.mode",
  "wifi.connect",
  "camera.list",
  "camera.select",
  "audio.devices.list",
  "audio.input.select",
  "audio.speaker.select",
  "bluetooth.scan",
  "bluetooth.manage",
  "audio.output.scan",
  "audio.output.select",
  "audio.output.disconnect",
  "radio.play",
  "radio.pause",
  "radio.stop",
  "weather.location.update",
  "settings.patch",
  "basePrompt.update",
  "navigation.open",
  "maintenance.open",
  "screen.blank",
  "app.reload",
  "photos.refresh",
  "scenario.start",
  "scenario.intake.confirm",
] as const;

export type CompanionCommandType = (typeof COMPANION_COMMAND_TYPES)[number];

export type CompanionCommand = {
  id: string;
  type: CompanionCommandType;
  payload?: unknown;
};

export type CompanionInboundMessage =
  | { type: "welcome"; desiredState?: Record<string, unknown> }
  | {
      type: "settings.changed";
      patientId: string;
      changedAt?: string;
      desiredState?: Record<string, unknown>;
    }
  | { type: "state.request" }
  | { type: "command"; command: CompanionCommand };

export type CompanionGlobalSettingsPatch = {
  weatherOpen?: boolean;
  lowPerformanceMode?: boolean;
  globalInfoSoundDisabled?: boolean;
  notificationDebugEnabled?: boolean;
  notificationDebugVariant?: string;
  smilieExpression?: string;
  vadSilenceDurationMs?: number;
  realtimeVoice?: RealtimeVoice;
  realtimeSpeakingSpeed?: number;
};

export type NormalizedCompanionCommand =
  | { id: string; type: "wifi.scan" }
  | { id: string; type: "wifi.mode"; mode: "wifi-preferred" | "wifi-only" | "sim-only" }
  | { id: string; type: "wifi.connect"; network: { ssid: string; passphrase: string; security: "wpa" | "wpa3" | "none" | "owe"; hidden: boolean } }
  | { id: string; type: "gait.open" | "gait.start" | "gait.stop" | "gait.cancel" | "gait.marker" }
  | { id: string; type: "gait.prepare"; settings: GaitSettings }
  | { id: string; type: "volume.set"; percent: number }
  | { id: string; type: "volume.mute"; muted: boolean }
  | { id: string; type: "brightness.set"; percent: number }
  | { id: string; type: "audio.devices.list" }
  | { id: string; type: "audio.input.select" | "audio.speaker.select"; deviceId: string | null }
  | { id: string; type: "camera.list" }
  | { id: string; type: "camera.select"; deviceId: string | null }
  | { id: string; type: "bluetooth.scan" }
  | { id: string; type: "bluetooth.manage"; action: "connect" | "disconnect" | "forget" | "configure" | "identify" | "test"; address: string; config?: PuckConfig }
  | { id: string; type: "audio.output.scan" }
  | {
      id: string;
      type: "audio.output.select";
      target: "internal" | string;
    }
  | { id: string; type: "audio.output.disconnect"; address: string }
  | { id: string; type: "radio.play"; stationId: string }
  | { id: string; type: "radio.pause" | "radio.stop" }
  | { id: string; type: "weather.location.update"; location: string }
  | {
      id: string;
      type: "settings.patch";
      patch: CompanionGlobalSettingsPatch;
    }
  | { id: string; type: "basePrompt.update"; prompt: string }
  | { id: string; type: "navigation.open"; path: string }
  | { id: string; type: "maintenance.open"; durationMinutes: number }
  | { id: string; type: "screen.blank" }
  | { id: string; type: "app.reload" }
  | {
      id: string;
      type: "photos.refresh";
      revision: string | number | null;
    }
  | {
      id: string;
      type: "scenario.start";
      scenarioId:
        | "scenario1"
        | "scenario2"
        | "scenario3"
        | "scenario4"
        | "scenario5"
        | "scenario6"
        | "scenario7";
      delayed: boolean;
    }
  | { id: string; type: "scenario.intake.confirm" };

export class CompanionProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompanionProtocolError";
  }
}

const MAX_INBOUND_MESSAGE_BYTES = 128 * 1024;
const MAX_COMMAND_ID_LENGTH = 128;
const MAX_STATION_ID_LENGTH = 120;
const MAX_LOCATION_LENGTH = 160;
const MAX_PROMPT_LENGTH = 12_000;
const BLUETOOTH_ADDRESS = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const SCENARIO_IDS = new Set([
  "scenario1",
  "scenario2",
  "scenario3",
  "scenario4",
  "scenario5",
  "scenario6",
  "scenario7",
]);

const COMMAND_TYPE_SET = new Set<string>(COMPANION_COMMAND_TYPES);

const NAVIGATION_PATHS: Record<string, string> = {
  home: "/",
  main_menu: "/menu",
  menu: "/menu",
  guide: "/menu/guide",
  medication_plan: "/menu/medication-plan",
  scenarios: "/menu/scenarios",
  weather: "/menu/weather",
  home_assistant: "/menu/home-assistant",
  photos: "/menu/photos",
  picture_quiz: "/menu/picture-quiz",
  calendar: "/menu/calendar",
  radio: "/menu/radio",
  spotify: "/menu/spotify",
  youtube: "/menu/youtube",
  whatsapp: "/menu/whatsapp",
  clock: "/menu/clock",
  brightness: "/menu/brightness",
  call: "/menu/call",
  settings: "/settings",
  settings_menu: "/settings",
  settings_wifi: "/settings/wifi",
  settings_baseprompt: "/settings/baseprompt",
  settings_voicechat: "/settings/voicechat",
  settings_videocall: "/settings/videocall",
  settings_system: "/settings/system",
  settings_deviceinfo: "/settings/deviceinfo",
  settings_camera: "/settings/camera",
  settings_notifications: "/settings/notifications",
  settings_smilie: "/settings/smilie",
  settings_imageanalysis: "/settings/imageanalysis",
  settings_deepairesults: "/settings/deepairesults",
  settings_paperlesspaper: "/settings/paperlesspaper",
};

const ALLOWED_NAVIGATION_PATHS = new Set(Object.values(NAVIGATION_PATHS));

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function recordPayload(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

function commandId(value: unknown): string {
  if (typeof value !== "string") {
    throw new CompanionProtocolError("Command id must be a string.");
  }
  const id = value.trim();
  if (!id || id.length > MAX_COMMAND_ID_LENGTH) {
    throw new CompanionProtocolError("Command id is invalid.");
  }
  return id;
}

function commandType(value: unknown): CompanionCommandType {
  if (typeof value !== "string" || !COMMAND_TYPE_SET.has(value)) {
    throw new CompanionProtocolError("Command type is not supported.");
  }
  return value as CompanionCommandType;
}

export function parseCompanionInboundMessage(
  rawValue: string,
): CompanionInboundMessage {
  if (
    new TextEncoder().encode(rawValue).byteLength > MAX_INBOUND_MESSAGE_BYTES
  ) {
    throw new CompanionProtocolError("Companion message is too large.");
  }

  let value: unknown;
  try {
    value = JSON.parse(rawValue);
  } catch {
    throw new CompanionProtocolError("Companion message must be valid JSON.");
  }

  if (!isRecord(value) || typeof value.type !== "string") {
    throw new CompanionProtocolError("Companion message is invalid.");
  }

  if (value.type === "welcome") {
    if (
      value.desiredState !== undefined &&
      value.desiredState !== null &&
      !isRecord(value.desiredState)
    ) {
      throw new CompanionProtocolError(
        "Welcome desiredState must be an object.",
      );
    }
    return {
      type: "welcome",
      ...(isRecord(value.desiredState)
        ? { desiredState: value.desiredState }
        : {}),
    };
  }

  if (value.type === "settings.changed") {
    if (typeof value.patientId !== "string" || !value.patientId.trim()) {
      throw new CompanionProtocolError("Settings change patientId is invalid.");
    }
    if (value.changedAt !== undefined && typeof value.changedAt !== "string") {
      throw new CompanionProtocolError("Settings change timestamp is invalid.");
    }
    if (
      value.desiredState !== undefined &&
      value.desiredState !== null &&
      !isRecord(value.desiredState)
    ) {
      throw new CompanionProtocolError(
        "Settings change desiredState must be an object.",
      );
    }
    return {
      type: "settings.changed",
      patientId: value.patientId.trim(),
      ...(typeof value.changedAt === "string"
        ? { changedAt: value.changedAt }
        : {}),
      ...(isRecord(value.desiredState)
        ? { desiredState: value.desiredState }
        : {}),
    };
  }

  if (value.type === "state.request") {
    return { type: "state.request" };
  }

  if (value.type !== "command" || !isRecord(value.command)) {
    throw new CompanionProtocolError(
      "Companion message type is not supported.",
    );
  }

  return {
    type: "command",
    command: {
      id: commandId(value.command.id),
      type: commandType(value.command.type),
      ...(Object.hasOwn(value.command, "payload")
        ? { payload: value.command.payload }
        : {}),
    },
  };
}

function numberFromPayload(
  payload: unknown,
  names: readonly string[],
): number | undefined {
  if (typeof payload === "number") return payload;
  const record = recordPayload(payload);
  if (!record) return undefined;
  for (const name of names) {
    if (typeof record[name] === "number") return record[name];
  }
  return undefined;
}

function stringFromPayload(
  payload: unknown,
  names: readonly string[],
): string | undefined {
  if (typeof payload === "string") return payload;
  const record = recordPayload(payload);
  if (!record) return undefined;
  for (const name of names) {
    if (typeof record[name] === "string") return record[name];
  }
  return undefined;
}

function normalizeSettingsPatch(
  payload: unknown,
): CompanionGlobalSettingsPatch {
  const outer = recordPayload(payload);
  const candidate =
    outer && isRecord(outer.patch)
      ? outer.patch
      : outer && isRecord(outer.settings)
        ? outer.settings
        : outer && isRecord(outer.globalSettings)
          ? outer.globalSettings
          : outer;

  if (!candidate) {
    throw new CompanionProtocolError("Settings patch must be an object.");
  }

  const patch: CompanionGlobalSettingsPatch = {};
  const booleanKeys = [
    "weatherOpen",
    "lowPerformanceMode",
    "globalInfoSoundDisabled",
    "notificationDebugEnabled",
  ] as const;
  const stringKeys = ["notificationDebugVariant", "smilieExpression"] as const;
  const allowedKeys = new Set<string>([
    ...booleanKeys,
    ...stringKeys,
    "vadSilenceDurationMs",
    "realtimeVoice",
    "realtimeSpeakingSpeed",
  ]);

  for (const key of Object.keys(candidate)) {
    if (!allowedKeys.has(key)) {
      throw new CompanionProtocolError(
        `Setting ${key} is not remotely writable.`,
      );
    }
  }

  for (const key of booleanKeys) {
    if (!Object.hasOwn(candidate, key)) continue;
    if (typeof candidate[key] !== "boolean") {
      throw new CompanionProtocolError(`Setting ${key} must be boolean.`);
    }
    patch[key] = candidate[key];
  }

  for (const key of stringKeys) {
    if (!Object.hasOwn(candidate, key)) continue;
    const value = candidate[key];
    if (typeof value !== "string" || !value.trim() || value.length > 120) {
      throw new CompanionProtocolError(
        `Setting ${key} must be a short string.`,
      );
    }
    patch[key] = value.trim();
  }

  if (Object.hasOwn(candidate, "vadSilenceDurationMs")) {
    const value = candidate.vadSilenceDurationMs;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 300 ||
      value > 3000
    ) {
      throw new CompanionProtocolError(
        "Setting vadSilenceDurationMs must be between 300 and 3000.",
      );
    }
    patch.vadSilenceDurationMs = Math.round(value / 100) * 100;
  }

  if (Object.hasOwn(candidate, "realtimeVoice")) {
    const value = candidate.realtimeVoice;
    if (!isRealtimeVoice(value)) {
      throw new CompanionProtocolError(
        "Setting realtimeVoice must be a supported Realtime voice.",
      );
    }
    patch.realtimeVoice = value;
  }

  if (Object.hasOwn(candidate, "realtimeSpeakingSpeed")) {
    const value = candidate.realtimeSpeakingSpeed;
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0.25 ||
      value > 1.5
    ) {
      throw new CompanionProtocolError(
        "Setting realtimeSpeakingSpeed must be between 0.25 and 1.5.",
      );
    }
    patch.realtimeSpeakingSpeed = value;
  }

  if (Object.keys(patch).length === 0) {
    throw new CompanionProtocolError("Settings patch is empty.");
  }
  return patch;
}

export function navigationPathFromPayload(payload: unknown): string {
  const record = recordPayload(payload);
  const section =
    record && typeof record.section === "string"
      ? record.section.trim().toLowerCase()
      : "";
  const rawValue = stringFromPayload(payload, ["path", "view", "target"]);
  if (!rawValue) {
    throw new CompanionProtocolError("Navigation command requires a view.");
  }

  if (rawValue.startsWith("/")) {
    const normalizedPath = rawValue.replace(/\/+$/, "") || "/";
    if (!ALLOWED_NAVIGATION_PATHS.has(normalizedPath)) {
      throw new CompanionProtocolError("Navigation path is not allowed.");
    }
    return normalizedPath;
  }

  let normalizedView = rawValue
    .trim()
    .toLowerCase()
    .replace(/[.\s/-]+/g, "_");
  if (normalizedView === "settings" && section) {
    normalizedView = `settings_${section.replace(/[.\s/-]+/g, "_")}`;
  }
  const path = NAVIGATION_PATHS[normalizedView];
  if (!path) {
    throw new CompanionProtocolError("Navigation view is not allowed.");
  }
  return path;
}

export function normalizeCompanionCommand(
  command: CompanionCommand,
): NormalizedCompanionCommand {
  const id = commandId(command.id);
  if (command.type === "gait.prepare") return { id, type: command.type, settings: parseGaitSettings(command.payload) };
  if (command.type === "gait.open" || command.type === "gait.start" || command.type === "gait.stop" || command.type === "gait.cancel" || command.type === "gait.marker") {
    if (command.payload !== undefined) throw new CompanionProtocolError("Dieser Gangbefehl erwartet keine Parameter.");
    return { id, type: command.type };
  }

  if (command.type === "volume.set") {
    const percent = numberFromPayload(command.payload, [
      "percent",
      "volumePercent",
      "value",
    ]);
    if (
      percent === undefined ||
      !Number.isFinite(percent) ||
      percent < 0 ||
      percent > 100
    ) {
      throw new CompanionProtocolError("Volume must be between 0 and 100.");
    }
    return { id, type: command.type, percent: Math.round(percent) };
  }

  if (command.type === "volume.mute") {
    let muted = true;
    if (typeof command.payload === "boolean") muted = command.payload;
    else if (
      isRecord(command.payload) &&
      Object.hasOwn(command.payload, "muted")
    ) {
      if (typeof command.payload.muted !== "boolean") {
        throw new CompanionProtocolError("Muted must be boolean.");
      }
      muted = command.payload.muted;
    }
    return { id, type: command.type, muted };
  }

  if (command.type === "brightness.set") {
    const percent = numberFromPayload(command.payload, [
      "percent",
      "brightnessPercent",
      "value",
    ]);
    if (
      percent === undefined ||
      !Number.isFinite(percent) ||
      percent < 0 ||
      percent > 100
    ) {
      throw new CompanionProtocolError("Brightness must be between 0 and 100.");
    }
    return { id, type: command.type, percent: Math.round(percent) };
  }

  if (command.type === "audio.input.select" || command.type === "audio.speaker.select") {
    const payload = recordPayload(command.payload);
    const deviceId = payload?.deviceId;
    if (!payload || Object.keys(payload).some(key => key !== "deviceId") ||
        (deviceId !== null && (typeof deviceId !== "string" || !deviceId.trim() || deviceId.length > 256))) {
      throw new CompanionProtocolError("Die Audioauswahl ist ungültig.");
    }
    return { id, type: command.type, deviceId };
  }
  if (command.type === "audio.devices.list") {
    if (command.payload != null && (!isRecord(command.payload) || Object.keys(command.payload).length)) {
      throw new CompanionProtocolError("Die Audioabfrage erwartet keine Parameter.");
    }
    return { id, type: command.type };
  }

  if (command.type === "wifi.mode") {
    const p = recordPayload(command.payload);
    if (!p || Object.keys(p).some(key => key !== "mode") || !["wifi-preferred", "wifi-only", "sim-only"].includes(String(p.mode))) {
      throw new CompanionProtocolError("Ungültiger Verbindungsmodus.");
    }
    return { id, type: command.type, mode: p.mode as "wifi-preferred" | "wifi-only" | "sim-only" };
  }
  if (command.type === "wifi.scan") {
    if (command.payload != null && (!isRecord(command.payload) || Object.keys(command.payload).length)) {
      throw new CompanionProtocolError("Die WLAN-Suche erwartet keine Parameter.");
    }
    return { id, type: command.type };
  }
  if (command.type === "wifi.connect") {
    const p = recordPayload(command.payload);
    if (!p || Object.keys(p).some(key => !["ssid", "passphrase", "security", "hidden"].includes(key)) ||
        typeof p.ssid !== "string" || !p.ssid.trim() || new TextEncoder().encode(p.ssid).length > 32 || p.ssid.includes("\0") ||
        typeof p.passphrase !== "string" || p.passphrase.includes("\0") ||
        !["wpa", "wpa3", "none", "owe"].includes(String(p.security)) || typeof p.hidden !== "boolean") {
      throw new CompanionProtocolError("Die WLAN-Zugangsdaten sind ungültig.");
    }
    const bytes = new TextEncoder().encode(p.passphrase).length;
    if ((p.security === "wpa" && !/^[a-fA-F0-9]{64}$/.test(p.passphrase) && (bytes < 8 || bytes > 63)) ||
        (p.security === "wpa3" && (bytes < 1 || bytes > 63)) ||
        (["none", "owe"].includes(String(p.security)) && bytes !== 0)) {
      throw new CompanionProtocolError("Bitte prüfe das WLAN-Passwort.");
    }
    return { id, type: command.type, network: { ssid: p.ssid, passphrase: p.passphrase,
      security: p.security as "wpa" | "wpa3" | "none" | "owe", hidden: p.hidden } };
  }

  if (command.type === "camera.select") {
    const payload = recordPayload(command.payload);
    const deviceId = payload?.deviceId;
    if (deviceId !== null && (typeof deviceId !== "string" || !deviceId.trim() || deviceId.length > 256)) {
      throw new CompanionProtocolError("Die Kameraauswahl ist ungültig.");
    }
    return { id, type: command.type, deviceId };
  }

  if (command.type === "camera.list") {
    if (command.payload != null && (!isRecord(command.payload) || Object.keys(command.payload).length)) {
      throw new CompanionProtocolError("Die Kameraabfrage erwartet keine Parameter.");
    }
    return { id, type: command.type };
  }

  if (command.type === "bluetooth.scan") {
    if (command.payload !== undefined && (!recordPayload(command.payload) || Object.keys(command.payload as object).length))
      throw new CompanionProtocolError("Bluetooth search does not accept a payload.");
    return { id, type: command.type };
  }
  if (command.type === "bluetooth.manage") {
    const p = recordPayload(command.payload);
    const action = p?.action;
    const address = typeof p?.address === "string" ? p.address.toUpperCase() : "";
    if (!p || !["connect", "disconnect", "forget", "configure", "identify", "test"].includes(String(action)) ||
        !BLUETOOTH_ADDRESS.test(address) || Object.keys(p).some(k => !["action", "address", "config"].includes(k)) ||
        (action === "configure" ? !validPuckConfig(p.config) : p.config !== undefined))
      throw new CompanionProtocolError("Invalid Bluetooth command.");
    return { id, type: command.type, action: action as "connect" | "disconnect" | "forget" | "configure" | "identify" | "test", address,
      ...(action === "configure" ? { config: p.config as PuckConfig } : {}) };
  }

  if (command.type === "audio.output.scan") {
    if (command.payload !== undefined && command.payload !== null) {
      const payload = recordPayload(command.payload);
      if (!payload || Object.keys(payload).length > 0) {
        throw new CompanionProtocolError(
          "Audio output scan does not accept a payload.",
        );
      }
    }
    return { id, type: command.type };
  }

  if (command.type === "audio.output.select") {
    const rawTarget = stringFromPayload(command.payload, [
      "target",
      "address",
      "deviceAddress",
    ]);
    const target = rawTarget?.trim();
    if (target === "internal") {
      return { id, type: command.type, target };
    }
    const normalizedAddress = target?.toUpperCase();
    if (!normalizedAddress || !BLUETOOTH_ADDRESS.test(normalizedAddress)) {
      throw new CompanionProtocolError("Audio output target is invalid.");
    }
    return { id, type: command.type, target: normalizedAddress };
  }

  if (command.type === "audio.output.disconnect") {
    const rawAddress = stringFromPayload(command.payload, [
      "address",
      "deviceAddress",
    ]);
    const address = rawAddress?.trim().toUpperCase();
    if (!address || !BLUETOOTH_ADDRESS.test(address)) {
      throw new CompanionProtocolError(
        "Bluetooth device address is invalid.",
      );
    }
    return { id, type: command.type, address };
  }

  if (command.type === "radio.play") {
    const stationId = stringFromPayload(command.payload, ["stationId", "id"]);
    const normalizedStationId = stationId?.trim();
    if (
      !normalizedStationId ||
      normalizedStationId.length > MAX_STATION_ID_LENGTH
    ) {
      throw new CompanionProtocolError("Radio play requires a stationId.");
    }
    return { id, type: command.type, stationId: normalizedStationId };
  }

  if (command.type === "radio.pause" || command.type === "radio.stop") {
    return { id, type: command.type };
  }

  if (command.type === "weather.location.update") {
    const location = stringFromPayload(command.payload, ["location", "value"]);
    const normalizedLocation = location?.trim();
    if (
      !normalizedLocation ||
      normalizedLocation.length > MAX_LOCATION_LENGTH
    ) {
      throw new CompanionProtocolError("Weather location is invalid.");
    }
    return { id, type: command.type, location: normalizedLocation };
  }

  if (command.type === "settings.patch") {
    return {
      id,
      type: command.type,
      patch: normalizeSettingsPatch(command.payload),
    };
  }

  if (command.type === "basePrompt.update") {
    const prompt = stringFromPayload(command.payload, [
      "basePrompt",
      "prompt",
      "value",
    ]);
    if (prompt === undefined || prompt.length > MAX_PROMPT_LENGTH) {
      throw new CompanionProtocolError("Base prompt is invalid.");
    }
    return { id, type: command.type, prompt };
  }

  if (command.type === "navigation.open") {
    return {
      id,
      type: command.type,
      path: navigationPathFromPayload(command.payload),
    };
  }

  if (command.type === "maintenance.open") {
    const durationMinutes =
      numberFromPayload(command.payload, ["durationMinutes", "minutes"]) ?? 10;
    if (
      !Number.isFinite(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > 30
    ) {
      throw new CompanionProtocolError(
        "Maintenance duration must be between 1 and 30 minutes.",
      );
    }
    return {
      id,
      type: command.type,
      durationMinutes: Math.round(durationMinutes),
    };
  }

  if (command.type === "screen.blank") {
    if (command.payload !== undefined && command.payload !== null) {
      const payload = recordPayload(command.payload);
      if (!payload || Object.keys(payload).length > 0) {
        throw new CompanionProtocolError(
          "Blank screen does not accept a payload.",
        );
      }
    }
    return { id, type: command.type };
  }

  if (command.type === "app.reload") {
    return { id, type: command.type };
  }

  if (command.type === "scenario.start") {
    const payload = recordPayload(command.payload);
    const scenarioId = payload?.scenarioId;
    if (typeof scenarioId !== "string" || !SCENARIO_IDS.has(scenarioId)) {
      throw new CompanionProtocolError("Scenario id is invalid.");
    }
    if (
      payload?.delayed !== undefined &&
      typeof payload.delayed !== "boolean"
    ) {
      throw new CompanionProtocolError("Scenario delay is invalid.");
    }
    return {
      id,
      type: command.type,
      scenarioId: scenarioId as Extract<
        NormalizedCompanionCommand,
        { type: "scenario.start" }
      >["scenarioId"],
      delayed: payload?.delayed === true,
    };
  }

  if (command.type === "scenario.intake.confirm") {
    if (command.payload !== undefined && command.payload !== null) {
      const payload = recordPayload(command.payload);
      if (!payload || Object.keys(payload).length > 0) {
        throw new CompanionProtocolError(
          "Scenario intake confirmation does not accept a payload.",
        );
      }
    }
    return { id, type: command.type };
  }

  const payload = recordPayload(command.payload);
  const revision = payload?.revision ?? payload?.version ?? null;
  if (
    revision !== null &&
    typeof revision !== "string" &&
    typeof revision !== "number"
  ) {
    throw new CompanionProtocolError(
      "Photo revision must be a string or number.",
    );
  }
  return { id, type: "photos.refresh", revision };
}

function desiredRecord(
  desiredState: Record<string, unknown>,
  key: string,
): Record<string, unknown> | null {
  return recordPayload(desiredState[key]);
}

export function desiredStateToCommands(
  desiredState: Record<string, unknown> | undefined,
): CompanionCommand[] {
  if (!desiredState) return [];
  const commands: CompanionCommand[] = [];
  let index = 0;
  const add = (type: CompanionCommandType, payload?: unknown) => {
    commands.push({ id: `desired-${index++}`, type, payload });
  };

  const volume = desiredRecord(desiredState, "volume");
  const volumePercent =
    typeof desiredState.volumePercent === "number"
      ? desiredState.volumePercent
      : (volume?.percent ?? volume?.volumePercent);
  if (typeof volumePercent === "number") {
    add("volume.set", { percent: volumePercent });
  }
  const muted =
    typeof desiredState.muted === "boolean"
      ? desiredState.muted
      : volume?.muted;
  if (typeof muted === "boolean") add("volume.mute", { muted });

  const radio = desiredRecord(desiredState, "radio");
  const stationId =
    typeof desiredState.radioStationId === "string"
      ? desiredState.radioStationId
      : radio?.stationId;
  const playbackState =
    typeof desiredState.radioPlaybackState === "string"
      ? desiredState.radioPlaybackState
      : (radio?.playbackState ?? radio?.playback);
  const radioPlaying =
    typeof desiredState.radioPlaying === "boolean"
      ? desiredState.radioPlaying
      : radio?.playing;
  if (playbackState === "paused") {
    add("radio.pause");
  } else if (
    radioPlaying === false ||
    playbackState === "idle" ||
    playbackState === "stopped"
  ) {
    add("radio.stop");
  } else if (typeof stationId === "string" && stationId.trim()) {
    add("radio.play", { stationId });
  }

  const weather = desiredRecord(desiredState, "weather");
  const weatherLocation =
    typeof desiredState.weatherLocation === "string"
      ? desiredState.weatherLocation
      : weather?.location;
  if (typeof weatherLocation === "string") {
    add("weather.location.update", { location: weatherLocation });
  }

  const desiredSettings = desiredRecord(desiredState, "settings");
  const globalSettings =
    recordPayload(desiredState.globalSettings) ??
    recordPayload(desiredSettings?.globalSettings) ??
    desiredSettings;
  if (isRecord(globalSettings) && Object.keys(globalSettings).length > 0) {
    add("settings.patch", globalSettings);
  }

  const voiceAssistant = desiredRecord(desiredState, "voiceAssistant");
  if (isRealtimeVoice(voiceAssistant?.voice)) {
    add("settings.patch", { realtimeVoice: voiceAssistant.voice });
  }

  if (
    typeof voiceAssistant?.speakingSpeed === "number" &&
    Number.isFinite(voiceAssistant.speakingSpeed) &&
    voiceAssistant.speakingSpeed >= 0.25 &&
    voiceAssistant.speakingSpeed <= 1.5
  ) {
    add("settings.patch", {
      realtimeSpeakingSpeed: voiceAssistant.speakingSpeed,
    });
  }

  if (typeof voiceAssistant?.prompt === "string") {
    add("basePrompt.update", { prompt: voiceAssistant.prompt });
  }

  if (typeof desiredState.basePrompt === "string") {
    add("basePrompt.update", { prompt: desiredState.basePrompt });
  }

  const navigation = desiredState.navigation;
  if (typeof navigation === "string" || isRecord(navigation)) {
    add("navigation.open", navigation);
  } else if (typeof desiredState.navigationPath === "string") {
    add("navigation.open", { path: desiredState.navigationPath });
  } else if (typeof desiredState.view === "string") {
    add("navigation.open", { view: desiredState.view });
  }

  const photos = desiredRecord(desiredState, "photos");
  const photosRevision = desiredState.photosRevision ?? photos?.revision;
  if (
    typeof photosRevision === "string" ||
    typeof photosRevision === "number"
  ) {
    add("photos.refresh", { revision: photosRevision });
  }

  return commands;
}

export function resolveCompanionSocketUrl(
  configuredUrl: string,
  browserLocation: string,
): string | null {
  const value = configuredUrl.trim();
  if (!value) return null;
  try {
    const url = new URL(value, browserLocation);
    if (url.protocol === "http:") url.protocol = "ws:";
    if (url.protocol === "https:") url.protocol = "wss:";
    return url.protocol === "ws:" || url.protocol === "wss:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function companionSocketUrlWithCredentials(input: {
  configuredUrl: string;
  browserLocation: string;
  deviceId: string;
  token: string;
}): string | null {
  const deviceId = input.deviceId.trim();
  const token = input.token.trim();
  if (!deviceId || !token) return null;
  const resolved = resolveCompanionSocketUrl(
    input.configuredUrl,
    input.browserLocation,
  );
  if (!resolved) return null;
  const url = new URL(resolved);
  url.searchParams.set("deviceId", deviceId);
  // Keep the long-lived credential out of upgrade URLs and access logs. The
  // bridge sends it in its first encrypted WebSocket message instead.
  url.searchParams.delete("token");
  url.searchParams.delete("deviceToken");
  return url.toString();
}

export function resolveCompanionSyncSocketUrl(input: {
  configuredUrl: string;
  companionApiUrl: string;
  browserLocation: string;
}): string | null {
  if (input.configuredUrl.trim()) {
    return resolveCompanionSocketUrl(
      input.configuredUrl,
      input.browserLocation,
    );
  }

  const apiUrl = input.companionApiUrl.trim();
  if (!apiUrl) return null;
  try {
    const url = new URL(apiUrl, input.browserLocation);
    if (url.protocol === "http:") url.protocol = "ws:";
    else if (url.protocol === "https:") url.protocol = "wss:";
    else if (url.protocol !== "ws:" && url.protocol !== "wss:") return null;
    if (url.username || url.password) return null;
    const basePath = url.pathname.replace(/\/+$/, "");
    url.pathname = `${
      basePath.endsWith("/v1") ? basePath : `${basePath}/v1`
    }/companion/ws/sync`;
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
