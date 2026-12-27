import { getBluetoothState, type BluetoothState } from "@/lib/bluetoothControl";
import { getAudioDevices, validateAudioSelection, type AudioDevicesState } from "@/lib/audioDevices";
import { CAMERA_SELECTION_EVENT, getCameraState, selectCamera, type CameraState } from "@/lib/cameraControl";
import { executeGaitAction, GAIT_STATE_EVENT, readGaitState, waitForGaitControls, type GaitState } from "../GaitAssessment/gaitControl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { getDeviceCredential } from "@/lib/devicePairing";
import {
  DEVICE_CONTROLLER_INPUT_EVENT,
  isDeviceControllerControl,
  type DeviceControllerInputDetail,
} from "@/lib/controllerInput";
import {
  deviceSettingsApi,
  useGetDeviceSettingsQuery,
} from "@/store/deviceSettingsApi";
import {
  readStoredBasePrompt,
  subscribeToStoredBasePrompt,
  writeStoredBasePrompt,
} from "../LiveMedicationAudioChat/promptStorage";
import { useDeviceControl } from "../DeviceControl";
import { useGlobal } from "../Wrapper/GlobalProvider";
import { useSpotifyPlayback } from "../Spotify";
import {
  getScreenBrightness,
  setScreenBrightness,
  subscribeToScreenBrightness,
  type BrightnessResult,
} from "@/lib/brightnessControl";
import {
  disconnectAudioOutput,
  getAudioOutputState,
  scanAudioOutputs,
  selectAudioOutput,
  type AudioOutputState,
} from "@/lib/audioOutputControl";
import {
  getDeviceDiagnostics,
  subscribeToNetworkDiagnostics,
  type DeviceDiagnostics,
} from "@/lib/deviceDiagnostics";
import {
  COMPANION_PHOTOS_REFRESH_EVENT,
  COMPANION_SCENARIO_CONFIRM_INTAKE_EVENT,
  COMPANION_SCENARIO_START_EVENT,
  COMPANION_SCENARIO_STATE_EVENT,
  COMPANION_WEATHER_LOCATION_CHANGED_EVENT,
  type CompanionPhotosRefreshDetail,
  type CompanionScenarioConfirmIntakeDetail,
  type CompanionScenarioStartDetail,
  type CompanionScenarioState,
  type CompanionWeatherLocationChangedDetail,
  readCompanionScenarioState,
} from "./events";
import {
  COMPANION_COMMAND_TYPES,
  companionSocketUrlWithCredentials,
  CompanionProtocolError,
  desiredStateToCommands,
  normalizeCompanionCommand,
  parseCompanionInboundMessage,
  resolveCompanionSyncSocketUrl,
  type CompanionCommand,
} from "./protocol";

const WEATHER_LOCATION_STORAGE_KEY = "avatarmediki.weather.location";
const HEARTBEAT_INTERVAL_MS = 25_000;
const DEVICE_SETTINGS_POLLING_INTERVAL_MS = 15_000;
const AUDIO_OUTPUT_POLLING_INTERVAL_MS = 15_000;
const DEVICE_DIAGNOSTICS_POLLING_INTERVAL_MS = 30_000;
const RECONNECT_MIN_DELAY_MS = 1_000;
const RECONNECT_MAX_DELAY_MS = 30_000;
const MAX_ACK_CACHE_SIZE = 100;

type AckStatus = "applied" | "failed";

type CachedAck = {
  type: "ack";
  commandId: string;
  status: AckStatus;
  error?: string;
};

type ApplyResult = { reload?: boolean };

export type CompanionBridgeProps = {
  onWeatherLocationChange?: (location: string) => void;
  onPhotosRefresh?: (revision: string | number | null) => void;
  onMaintenanceOpen?: (durationMinutes: number) => void;
};

function readWeatherLocation(): string {
  const fallback = runtimeConfig.weatherLocation.trim() || "Leipzig";
  try {
    return (
      window.localStorage.getItem(WEATHER_LOCATION_STORAGE_KEY)?.trim() ||
      fallback
    );
  } catch {
    return fallback;
  }
}

function socketSend(socket: WebSocket | null, message: unknown): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  try {
    socket.send(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

function publicErrorMessage(error: unknown): string {
  const message =
    error instanceof CompanionProtocolError || error instanceof Error
      ? error.message
      : "Command could not be applied.";
  return message.slice(0, 240);
}

function reconnectDelay(attempt: number): number {
  const exponential = Math.min(
    RECONNECT_MAX_DELAY_MS,
    RECONNECT_MIN_DELAY_MS * 2 ** Math.min(attempt, 5),
  );
  const jitter = 0.8 + Math.random() * 0.4;
  return Math.round(exponential * jitter);
}

function reportedView(pathname: string): string {
  const viewByPath: Record<string, string> = {
    "/": "home",
    "/menu": "main_menu",
    "/menu/guide": "guide",
    "/menu/medication-plan": "medication_plan",
    "/menu/scenarios": "scenarios",
    "/menu/weather": "weather",
    "/menu/home-assistant": "home_assistant",
    "/menu/photos": "photos",
    "/menu/picture-quiz": "picture_quiz",
    "/menu/calendar": "calendar",
    "/menu/movement": "movement",
    "/menu/movement/coach": "movement",
    "/menu/gait": "gait",
    "/menu/movement/gait": "gait",
    "/menu/radio": "radio",
    "/menu/spotify": "spotify",
    "/menu/youtube": "youtube",
    "/menu/whatsapp": "whatsapp",
    "/menu/clock": "clock",
    "/menu/brightness": "brightness",
    "/menu/call": "call",
    "/settings": "settings",
  };
  if (pathname.startsWith("/menu/youtube/")) return "youtube";
  return viewByPath[pathname] || pathname;
}

function rememberAck(cache: Map<string, CachedAck>, ack: CachedAck) {
  cache.delete(ack.commandId);
  cache.set(ack.commandId, ack);
  while (cache.size > MAX_ACK_CACHE_SIZE) {
    const oldestId = cache.keys().next().value as string | undefined;
    if (!oldestId) break;
    cache.delete(oldestId);
  }
}

export default function CompanionBridge({
  onWeatherLocationChange,
  onPhotosRefresh,
  onMaintenanceOpen,
}: CompanionBridgeProps) {
  const {
    activeAppControls,
    isMuted,
    radioState,
    selectedRadioStation,
    setVolume,
    startRadio,
    stopRadio,
    mute,
    unmute,
    volumePercent,
  } = useDeviceControl();
  const { playback: spotifyPlayback } = useSpotifyPlayback();
  const { globalSettings, setGlobalSettings } = useGlobal();
  const dispatch = useDispatch();
  const { data: deviceSettings } = useGetDeviceSettingsQuery(undefined, {
    pollingInterval: DEVICE_SETTINGS_POLLING_INTERVAL_MS,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });
  const [weatherLocation, setWeatherLocation] = useState(readWeatherLocation);
  const [basePrompt, setBasePrompt] = useState(readStoredBasePrompt);
  const [screenBrightness, setScreenBrightnessState] =
    useState<BrightnessResult | null>(null);
  const [audioDevices, setAudioDevices] = useState<AudioDevicesState | null>(null);
  const [camera, setCamera] = useState<CameraState | null>(null);
  const [bluetooth, setBluetooth] = useState<BluetoothState | null>(null);
  const [audioOutput, setAudioOutput] = useState<AudioOutputState | null>(null);
  const [deviceDiagnostics, setDeviceDiagnostics] =
    useState<DeviceDiagnostics | null>(null);
  const [controllerBridgeState, setControllerBridgeState] =
    useState<NativeControllerState | null>(null);
  const [lastControllerInput, setLastControllerInput] =
    useState<DeviceControllerInputDetail | null>(null);
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [photosRevision, setPhotosRevision] = useState<string | number | null>(
    0,
  );
  const [gaitState, setGaitState] = useState<GaitState | null>(readGaitState);
  const [scenarioState, setScenarioState] =
    useState<CompanionScenarioState | null>(readCompanionScenarioState);
  const [radioReportedPlayback, setRadioReportedPlayback] = useState<
    "playing" | "paused" | "stopped"
  >(() =>
    radioState.playbackState === "playing" ||
    radioState.playbackState === "loading"
      ? "playing"
      : radioState.playbackState === "paused"
        ? "paused"
        : "stopped",
  );
  const socketRef = useRef<WebSocket | null>(null);
  const stateRef = useRef<Record<string, unknown>>({});
  const lastSentStateRef = useRef("");
  const inboundHandlerRef = useRef<
    (rawValue: string, socket: WebSocket) => Promise<void>
  >(async () => undefined);
  const [wifiNetworks, setWifiNetworks] = useState<unknown[]>([]);
  const [wifiMode, setWifiMode] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = () => { void window.avatarmedikiShell?.wifi?.mode?.().then(result => { if (active) setWifiMode(result.mode); }).catch(() => {}); };
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  const ackCacheRef = useRef(new Map<string, CachedAck>());

  useEffect(() => subscribeToStoredBasePrompt(setBasePrompt), []);
  useEffect(() => {
    let active = true;
    const refresh = () => { void getBluetoothState().then(value => { if (active) setBluetooth(value); }).catch(() => {}); };
    refresh();
    const interval = window.setInterval(refresh, 3000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const state = await getAudioDevices(globalSettings?.microphoneDeviceId, globalSettings?.audioOutputDeviceId);
      if (active) setAudioDevices(state);
    };
    void refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => { active = false; window.clearInterval(timer); navigator.mediaDevices?.removeEventListener("devicechange", refresh); };
  }, [globalSettings?.microphoneDeviceId, globalSettings?.audioOutputDeviceId]);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const result = await getCameraState();
      if (active) setCamera(result);
    };
    void refresh();
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    window.addEventListener(CAMERA_SELECTION_EVENT, refresh);
    const interval = window.setInterval(() => void refresh(), 15_000);
    return () => {
      active = false;
      window.clearInterval(interval);
      navigator.mediaDevices?.removeEventListener("devicechange", refresh);
      window.removeEventListener(CAMERA_SELECTION_EVENT, refresh);
    };
  }, []);


  useEffect(() => {
    const nativeController = window.avatarmedikiShell?.controller;
    if (!nativeController) return;

    let active = true;
    void nativeController
      .getState()
      .then((state) => {
        if (active) setControllerBridgeState(state);
      })
      .catch(() => undefined);
    const removeStateListener = nativeController.onState((state) => {
      if (active) setControllerBridgeState(state);
    });

    return () => {
      active = false;
      removeStateListener();
    };
  }, []);

  useEffect(() => {
    const handleControllerInput = (event: Event) => {
      const detail = (event as CustomEvent<DeviceControllerInputDetail>).detail;
      if (
        !detail ||
        !isDeviceControllerControl(detail.control) ||
        !Number.isFinite(detail.timestamp)
      ) {
        return;
      }
      setLastControllerInput(detail);
    };

    window.addEventListener(
      DEVICE_CONTROLLER_INPUT_EVENT,
      handleControllerInput,
    );
    return () =>
      window.removeEventListener(
        DEVICE_CONTROLLER_INPUT_EVENT,
        handleControllerInput,
      );
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToScreenBrightness(setScreenBrightnessState);
    void getScreenBrightness().then((result) => {
      if (active) setScreenBrightnessState(result);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    let requestPending = false;
    const refresh = async () => {
      if (requestPending) return;
      requestPending = true;
      try {
        const diagnostics = await getDeviceDiagnostics();
        if (active) setDeviceDiagnostics(diagnostics);
      } finally {
        requestPending = false;
      }
    };
    const unsubscribe = subscribeToNetworkDiagnostics(() => void refresh());
    void refresh();
    const interval = window.setInterval(
      () => void refresh(),
      DEVICE_DIAGNOSTICS_POLLING_INTERVAL_MS,
    );
    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let requestPending = false;
    const refresh = async () => {
      if (requestPending) return;
      requestPending = true;
      try {
        const state = await getAudioOutputState();
        if (active) setAudioOutput(state);
      } catch (error) {
        if (active) {
          setAudioOutput({
            available: false,
            controller: "unsupported",
            selectedDeviceAddress: null,
            activeDeviceAddress: null,
            devices: [],
            message:
              error instanceof Error
                ? error.message
                : "Die Audioausgänge konnten nicht gelesen werden.",
          });
        }
      } finally {
        requestPending = false;
      }
    };
    void refresh();
    const interval = window.setInterval(
      () => void refresh(),
      AUDIO_OUTPUT_POLLING_INTERVAL_MS,
    );
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const refresh = () => setGaitState(readGaitState());
    window.addEventListener(GAIT_STATE_EVENT, refresh);
    refresh();
    return () => window.removeEventListener(GAIT_STATE_EVENT, refresh);
  }, []);

  useEffect(() => {
    const updateScenarioState = (event: Event) => {
      setScenarioState(
        (event as CustomEvent<CompanionScenarioState>).detail || null,
      );
    };
    window.addEventListener(
      COMPANION_SCENARIO_STATE_EVENT,
      updateScenarioState,
    );
    setScenarioState(readCompanionScenarioState());
    return () => {
      window.removeEventListener(
        COMPANION_SCENARIO_STATE_EVENT,
        updateScenarioState,
      );
    };
  }, []);

  useEffect(() => {
    const configuredLocation = deviceSettings?.weather.location?.trim();
    if (!configuredLocation || configuredLocation === weatherLocation) return;
    try {
      window.localStorage.setItem(
        WEATHER_LOCATION_STORAGE_KEY,
        configuredLocation,
      );
    } catch {
      // The REST snapshot still remains authoritative for this session.
    }
    setWeatherLocation(configuredLocation);
    onWeatherLocationChange?.(configuredLocation);
    window.dispatchEvent(
      new CustomEvent<CompanionWeatherLocationChangedDetail>(
        COMPANION_WEATHER_LOCATION_CHANGED_EVENT,
        { detail: { location: configuredLocation } },
      ),
    );
  }, [
    deviceSettings?.weather.location,
    onWeatherLocationChange,
    weatherLocation,
  ]);

  useEffect(() => {
    if (
      radioState.playbackState === "playing" ||
      radioState.playbackState === "loading"
    ) {
      setRadioReportedPlayback("playing");
    } else if (radioState.playbackState === "paused") {
      setRadioReportedPlayback((current) =>
        current === "stopped" ? "stopped" : "paused",
      );
    } else if (
      radioState.playbackState === "idle" ||
      radioState.playbackState === "error"
    ) {
      setRadioReportedPlayback("stopped");
    }
  }, [radioState.playbackState]);

  const mediaState = useMemo(() => {
    const radioIsPlaying =
      radioState.playbackState === "playing" ||
      radioState.playbackState === "loading";
    const youtubeTitle =
      activeAppControls?.id === "youtube" &&
      typeof activeAppControls.state?.currentVideo === "string"
        ? activeAppControls.state.currentVideo
        : null;
    const youtubePlaylist =
      activeAppControls?.id === "youtube" &&
      typeof activeAppControls.state?.selectedPlaylist === "string"
        ? activeAppControls.state.selectedPlaylist
        : null;

    if (radioIsPlaying && selectedRadioStation) {
      return {
        source: "radio",
        sourceLabel: "Radio",
        title: selectedRadioStation.name,
        subtitle: selectedRadioStation.description,
        playback:
          radioState.playbackState === "loading" ? "loading" : "playing",
        artworkUrl: selectedRadioStation.logoSrc,
      };
    }

    if (spotifyPlayback.trackName && !spotifyPlayback.paused) {
      return {
        source: "spotify",
        sourceLabel: "Spotify",
        title: spotifyPlayback.trackName,
        subtitle: spotifyPlayback.artistName,
        playback: "playing",
        artworkUrl: spotifyPlayback.artworkUrl,
      };
    }

    if (youtubeTitle) {
      return {
        source: "youtube",
        sourceLabel: "YouTube",
        title: youtubeTitle,
        subtitle: youtubePlaylist,
        playback: "playing",
        artworkUrl: null,
      };
    }

    if (spotifyPlayback.trackName) {
      return {
        source: "spotify",
        sourceLabel: "Spotify",
        title: spotifyPlayback.trackName,
        subtitle: spotifyPlayback.artistName,
        playback: "paused",
        artworkUrl: spotifyPlayback.artworkUrl,
      };
    }

    if (
      radioState.playbackState === "paused" &&
      selectedRadioStation
    ) {
      return {
        source: "radio",
        sourceLabel: "Radio",
        title: selectedRadioStation.name,
        subtitle: selectedRadioStation.description,
        playback: "paused",
        artworkUrl: selectedRadioStation.logoSrc,
      };
    }

    return null;
  }, [
    activeAppControls,
    radioState.playbackState,
    selectedRadioStation,
    spotifyPlayback.artistName,
    spotifyPlayback.artworkUrl,
    spotifyPlayback.paused,
    spotifyPlayback.trackName,
  ]);

  useEffect(() => {
    const syncPath = () => setPathname(window.location.pathname);
    const syncWeatherStorage = (event: StorageEvent) => {
      if (event.key === WEATHER_LOCATION_STORAGE_KEY) {
        const location = readWeatherLocation();
        setWeatherLocation(location);
        onWeatherLocationChange?.(location);
      }
    };
    window.addEventListener("popstate", syncPath);
    window.addEventListener("storage", syncWeatherStorage);
    return () => {
      window.removeEventListener("popstate", syncPath);
      window.removeEventListener("storage", syncWeatherStorage);
    };
  }, [onWeatherLocationChange]);

  const currentState = useMemo(
    () => ({
      wifi: { available: Boolean(window.avatarmedikiShell?.wifi?.remoteConnect), networks: wifiNetworks, mode: wifiMode, modeAvailable: Boolean(window.avatarmedikiShell?.wifi?.setMode) },
      volume: {
        percent: volumePercent,
        muted: isMuted,
      },
      brightness: {
        available: screenBrightness?.available === true,
        percent: screenBrightness?.percent ?? null,
        controller: screenBrightness?.controller ?? "unsupported",
      },
      camera,
      audioDevices,
      bluetooth,
      audioOutput: audioOutput || {
        available: false,
        controller: "unsupported",
        selectedDeviceAddress: null,
        activeDeviceAddress: null,
        devices: [],
        message: "Die Audioausgänge werden geladen.",
      },
      ...(deviceDiagnostics
        ? {
            performance: deviceDiagnostics.performance ?? null,
            memoryHistory: deviceDiagnostics.memoryHistory ?? null,
            battery: deviceDiagnostics.battery,
            network: deviceDiagnostics.network,
          }
        : {}),
      radio: {
        stationId: selectedRadioStation?.id || null,
        playback: radioReportedPlayback,
      },
      media: mediaState,
      controller: {
        available: Boolean(window.avatarmedikiShell?.controller),
        bridge: controllerBridgeState,
        lastInput: lastControllerInput,
      },
      weather: { location: weatherLocation },
      settings: globalSettings || {},
      basePrompt,
      view: reportedView(pathname),
      photosRevision,
      scenario: scenarioState,
      gait: gaitState,
    }),
    [
      wifiNetworks,
      wifiMode,
      audioOutput,
      bluetooth,
      audioDevices,
      camera,
      basePrompt,
      controllerBridgeState,
      deviceDiagnostics,
      globalSettings,
      isMuted,
      lastControllerInput,
      mediaState,
      pathname,
      photosRevision,
      radioReportedPlayback,
      scenarioState,
      gaitState,
      screenBrightness,
      selectedRadioStation?.id,
      volumePercent,
      weatherLocation,
    ],
  );
  stateRef.current = currentState;

  const sendState = useCallback((force = false, socket = socketRef.current) => {
    const serializedState = JSON.stringify(stateRef.current);
    if (!force && serializedState === lastSentStateRef.current) return false;
    const sent = socketSend(socket, {
      type: "state",
      deviceId:
        getDeviceCredential()?.deviceId ||
        runtimeConfig.avatarMedikiDeviceId.trim() ||
        runtimeConfig.deviceId.trim(),
      state: stateRef.current,
    });
    if (sent) lastSentStateRef.current = serializedState;
    return sent;
  }, []);

  useEffect(() => {
    sendState();
  }, [currentState, sendState]);

  const applyCommand = useCallback(
    async (command: CompanionCommand): Promise<ApplyResult> => {
      const normalized = normalizeCompanionCommand(command);
      if (normalized.type === "wifi.mode") {
        const wifi = window.avatarmedikiShell?.wifi;
        if (!wifi?.setMode) throw new Error("Bitte aktualisiere das Gerät für die Verbindungsmodi.");
        const result = await wifi.setMode({ mode: normalized.mode });
        setWifiMode(result.mode);
        if (result.mode === "sim-only") setWifiNetworks([]);
        return {};
      }
      if (normalized.type === "wifi.scan" || normalized.type === "wifi.connect") {
        const wifi = window.avatarmedikiShell?.wifi;
        if (!wifi?.remoteConnect) throw new Error("WLAN-Fernsteuerung ist nicht verfügbar. Bitte aktualisiere das Gerät.");
        if (normalized.type === "wifi.connect") await wifi.remoteConnect(normalized.network);
        // Scan results contain no credentials and are published as transient state.
        const result = await wifi.scan().catch(() => null) as { networks?: unknown[] } | null;
        if (result?.networks) setWifiNetworks(result.networks);
        else if (normalized.type === "wifi.scan") throw new Error("WLAN-Suche fehlgeschlagen. Bitte erneut versuchen.");
        return {};
      }
      if (normalized.type === "gait.open") {
        const path = "/menu/gait";
        if (window.location.pathname !== path) {
          window.history.pushState({ companionNavigation: true }, "", path);
          setPathname(path);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
        await waitForGaitControls();
        return {};
      }
      if (normalized.type === "gait.prepare") {
        await executeGaitAction("prepare", normalized.settings);
        return {};
      }
      if (normalized.type === "gait.start" || normalized.type === "gait.stop" || normalized.type === "gait.cancel" || normalized.type === "gait.marker") {
        const action = normalized.type === "gait.start" ? "start" : normalized.type === "gait.stop" ? "stop" : normalized.type === "gait.cancel" ? "cancel" : "marker";
        await executeGaitAction(action);
        return {};
      }


      if (normalized.type === "volume.set") {
        const result = await setVolume(normalized.percent);
        if (!result.ok) throw new Error(result.error.message);
        return {};
      }
      if (normalized.type === "volume.mute") {
        const result = await (normalized.muted ? mute() : unmute());
        if (!result.ok) throw new Error(result.error.message);
        return {};
      }
      if (normalized.type === "brightness.set") {
        const result = await setScreenBrightness(normalized.percent);
        setScreenBrightnessState(result);
        return {};
      }
      if (normalized.type === "camera.list" || normalized.type === "camera.select") {
        const result = normalized.type === "camera.select"
          ? await selectCamera(normalized.deviceId)
          : await getCameraState();
        setCamera(result);
        if (!result.available) throw new CompanionProtocolError(result.message || "Kamerazugriff ist nicht verfügbar.");
        return {};
      }
      if (normalized.type === "audio.devices.list") {
        const result = await getAudioDevices(globalSettings?.microphoneDeviceId, globalSettings?.audioOutputDeviceId);
        setAudioDevices(result);
        if (!result.available) throw new CompanionProtocolError(result.message || "Audiozugriff ist nicht verfügbar.");
        return {};
      }
      if (normalized.type === "audio.input.select" || normalized.type === "audio.speaker.select") {
        const kind = normalized.type === "audio.input.select" ? "input" : "output";
        const deviceId = normalized.deviceId || "";
        await validateAudioSelection(kind, deviceId);
        setGlobalSettings(current => ({ ...current, [kind === "input" ? "microphoneDeviceId" : "audioOutputDeviceId"]: deviceId }));
        return {};
      }
      if (normalized.type === "bluetooth.scan" || normalized.type === "bluetooth.manage") {
        const bridge = window.avatarmedikiShell?.bluetooth;
        if (!bridge) throw new CompanionProtocolError("Die Bluetooth-Gerätesoftware muss aktualisiert werden.");
        const result = await bridge.command(normalized.type === "bluetooth.scan" ? "scan" : normalized.action,
          normalized.type === "bluetooth.manage" ? { address: normalized.address, config: normalized.config } : undefined);
        setBluetooth(result);
        if (normalized.type === "bluetooth.scan") setAudioOutput(await getAudioOutputState());
        return {};
      }
      if (normalized.type === "audio.output.scan") {
        const result = await scanAudioOutputs();
        setAudioOutput(result);
        if (!result.available) {
          throw new CompanionProtocolError(
            result.message || "Audio output scan is not available.",
          );
        }
        return {};
      }
      if (normalized.type === "audio.output.select") {
        const result = await selectAudioOutput(normalized.target);
        setAudioOutput(result);
        if (!result.available) {
          throw new CompanionProtocolError(
            result.message || "Audio output selection is not available.",
          );
        }
        return {};
      }
      if (normalized.type === "audio.output.disconnect") {
        const result = await disconnectAudioOutput(normalized.address);
        setAudioOutput(result);
        return {};
      }
      if (normalized.type === "radio.play") {
        const result = await startRadio(normalized.stationId);
        if (!result.ok) throw new CompanionProtocolError(result.error.message);
        setRadioReportedPlayback("playing");
        return {};
      }
      if (normalized.type === "radio.pause") {
        stopRadio();
        setRadioReportedPlayback("paused");
        return {};
      }
      if (normalized.type === "radio.stop") {
        stopRadio();
        setRadioReportedPlayback("stopped");
        return {};
      }
      if (normalized.type === "weather.location.update") {
        try {
          window.localStorage.setItem(
            WEATHER_LOCATION_STORAGE_KEY,
            normalized.location,
          );
        } catch {
          throw new CompanionProtocolError(
            "Weather location could not be stored.",
          );
        }
        setWeatherLocation(normalized.location);
        onWeatherLocationChange?.(normalized.location);
        window.dispatchEvent(
          new CustomEvent<CompanionWeatherLocationChangedDetail>(
            COMPANION_WEATHER_LOCATION_CHANGED_EVENT,
            { detail: { location: normalized.location } },
          ),
        );
        return {};
      }
      if (normalized.type === "settings.patch") {
        setGlobalSettings((current) => ({
          ...(current || {}),
          ...normalized.patch,
        }));
        return {};
      }
      if (normalized.type === "basePrompt.update") {
        setBasePrompt(writeStoredBasePrompt(normalized.prompt));
        return {};
      }
      if (normalized.type === "navigation.open") {
        if (window.location.pathname !== normalized.path) {
          window.history.pushState(
            { companionNavigation: true },
            "",
            normalized.path,
          );
        }
        setPathname(normalized.path);
        window.dispatchEvent(new PopStateEvent("popstate"));
        return {};
      }
      if (normalized.type === "maintenance.open") {
        if (!onMaintenanceOpen) {
          throw new CompanionProtocolError(
            "Maintenance mode is not available on the device.",
          );
        }
        onMaintenanceOpen(normalized.durationMinutes);
        return {};
      }
      if (normalized.type === "screen.blank") {
        const blankPath = "/";
        if (window.location.pathname !== blankPath) {
          window.history.pushState(
            { companionNavigation: true, blankScreen: true },
            "",
            blankPath,
          );
        }
        setPathname(blankPath);
        window.dispatchEvent(new PopStateEvent("popstate"));
        return { reload: true };
      }
      if (normalized.type === "photos.refresh") {
        const currentRevision = stateRef.current.photosRevision;
        const revision =
          normalized.revision ??
          (typeof currentRevision === "number"
            ? currentRevision + 1
            : Date.now());
        setPhotosRevision(revision);
        onPhotosRefresh?.(revision);
        window.dispatchEvent(
          new CustomEvent<CompanionPhotosRefreshDetail>(
            COMPANION_PHOTOS_REFRESH_EVENT,
            { detail: { revision } },
          ),
        );
        return {};
      }
      if (normalized.type === "scenario.start") {
        const scenarioPath = "/menu/scenarios";
        if (window.location.pathname !== scenarioPath) {
          window.history.pushState(
            { companionNavigation: true },
            "",
            scenarioPath,
          );
          setPathname(scenarioPath);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
        const detail: CompanionScenarioStartDetail = {
          scenarioId: normalized.scenarioId,
          delayed: normalized.delayed,
          handled: false,
        };
        window.dispatchEvent(
          new CustomEvent<CompanionScenarioStartDetail>(
            COMPANION_SCENARIO_START_EVENT,
            { detail },
          ),
        );
        if (!detail.handled) {
          throw new CompanionProtocolError(
            "Scenario controls are not available on the device.",
          );
        }
        return {};
      }
      if (normalized.type === "scenario.intake.confirm") {
        const detail: CompanionScenarioConfirmIntakeDetail = {
          handled: false,
        };
        window.dispatchEvent(
          new CustomEvent<CompanionScenarioConfirmIntakeDetail>(
            COMPANION_SCENARIO_CONFIRM_INTAKE_EVENT,
            { detail },
          ),
        );
        if (!detail.handled) {
          throw new CompanionProtocolError(
            "Intake confirmation is not available in the active scenario.",
          );
        }
        return {};
      }
      return { reload: true };
    },
    [
      globalSettings?.microphoneDeviceId,
      globalSettings?.audioOutputDeviceId,
      mute,
      onMaintenanceOpen,
      onPhotosRefresh,
      onWeatherLocationChange,
      setGlobalSettings,
      setVolume,
      startRadio,
      stopRadio,
      unmute,
    ],
  );

  const applyDesiredState = useCallback(
    async (desiredState: Record<string, unknown> | undefined) => {
      for (const command of desiredStateToCommands(desiredState)) {
        try {
          await applyCommand(command);
        } catch {
          // Desired state is best-effort. A following state message reports
          // what the device could actually apply.
        }
      }
    },
    [applyCommand],
  );

  const syncDeviceSettings = useCallback(() => {
    // A settings notification may only contain a partial snapshot. Re-read the
    // assigned profile and its complete calendar (including shared meetings).
    dispatch(deviceSettingsApi.util.invalidateTags(["Marketplace", "DeviceIdentity", "DeviceSettings"]));
  }, [dispatch]);

  const handleInbound = useCallback(
    async (rawValue: string, socket: WebSocket) => {
      let message;
      try {
        message = parseCompanionInboundMessage(rawValue);
      } catch {
        return;
      }

      if (message.type === "welcome") {
        // Wi-Fi changes can interrupt the socket. Replay only credential-free
        // results after authentication; commands/passwords are never retried.
        for (const ack of ackCacheRef.current.values()) socketSend(socket, ack);
        syncDeviceSettings();
        await applyDesiredState(message.desiredState);
        sendState(true, socket);
        return;
      }

      if (message.type === "settings.changed") {
        syncDeviceSettings();
        await applyDesiredState(message.desiredState);
        sendState(true, socket);
        return;
      }

      if (message.type === "state.request") {
        sendState(true, socket);
        return;
      }

      const cachedAck = ackCacheRef.current.get(message.command.id);
      if (cachedAck) {
        socketSend(socket, cachedAck);
        return;
      }

      let ack: CachedAck;
      let result: ApplyResult = {};
      try {
        result = await applyCommand(message.command);
        ack = {
          type: "ack",
          commandId: message.command.id,
          status: "applied",
        };
      } catch (error) {
        ack = {
          type: "ack",
          commandId: message.command.id,
          status: "failed",
          error: publicErrorMessage(error),
        };
      }

      rememberAck(ackCacheRef.current, ack);
      socketSend(socketRef.current || socket, ack);
      window.setTimeout(() => sendState(true, socket), 0);
      if (result.reload && ack.status === "applied") {
        window.setTimeout(() => window.location.reload(), 100);
      }
    },
    [applyCommand, applyDesiredState, sendState, syncDeviceSettings],
  );
  inboundHandlerRef.current = handleInbound;

  useEffect(() => {
    const credential = getDeviceCredential();
    const configuredUrl = resolveCompanionSyncSocketUrl({
      configuredUrl: runtimeConfig.companionDeviceSocketUrl,
      companionApiUrl:
        runtimeConfig.companionApiUrl || runtimeConfig.memoWssUrl,
      browserLocation: window.location.href,
    });
    const deviceToken = credential?.deviceApiKey || "";
    const deviceId = credential?.deviceId || "";
    const authenticatedSocketUrl = companionSocketUrlWithCredentials({
      configuredUrl: configuredUrl || "",
      browserLocation: window.location.href,
      deviceId,
      token: deviceToken,
    });
    if (!authenticatedSocketUrl) return;

    let disposed = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let inboundQueue = Promise.resolve();

    const clearHeartbeat = () => {
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const clearReconnect = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const scheduleReconnect = (connect: () => void) => {
      if (disposed || reconnectTimer !== null) return;
      const delay = reconnectDelay(reconnectAttempt++);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed || !navigator.onLine) return;
      clearReconnect();

      let socket: WebSocket;
      try {
        socket = new WebSocket(authenticatedSocketUrl);
      } catch {
        scheduleReconnect(connect);
        return;
      }
      socketRef.current = socket;

      socket.onopen = () => {
        if (disposed || socketRef.current !== socket) {
          socket.close();
          return;
        }
        lastSentStateRef.current = "";
        socketSend(socket, {
          type: "hello",
          role: "device",
          deviceId,
          token: deviceToken,
          capabilities: COMPANION_COMMAND_TYPES,
        });
        sendState(true, socket);
        clearHeartbeat();
        heartbeatTimer = window.setInterval(() => {
          sendState(true, socket);
        }, HEARTBEAT_INTERVAL_MS);
      };

      socket.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        reconnectAttempt = 0;
        inboundQueue = inboundQueue
          .then(() => inboundHandlerRef.current(event.data, socket))
          .catch(() => undefined);
      };

      socket.onclose = () => {
        if (socketRef.current === socket) socketRef.current = null;
        clearHeartbeat();
        scheduleReconnect(connect);
      };
      socket.onerror = () => socket.close();
    };

    const handleOnline = () => {
      reconnectAttempt = 0;
      if (!socketRef.current) connect();
    };
    const handleOffline = () => {
      clearReconnect();
      socketRef.current?.close();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    connect();

    return () => {
      disposed = true;
      clearReconnect();
      clearHeartbeat();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      const socket = socketRef.current;
      socketRef.current = null;
      socket?.close();
    };
  }, [sendState]);

  return null;
}
