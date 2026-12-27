import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { playbackVolumePercent as getPlaybackVolumePercent } from "@/lib/playbackVolume";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";

import {
  DEFAULT_APP_VOLUME_PERCENT,
  RADIO_STATIONS,
  EMPTY_SCREEN_ACTION_PARAMETERS,
  DeviceControlContext,
  findRadioStation,
  type RadioStation,
  type RadioPlaybackState,
  type RelativeAppAction,
  type RadioState,
  type VolumeAction,
  type VolumeControlResult,
  type RadioControlResult,
  type ActiveAppNavigationState,
  type ActiveAppControlsRegistration,
  type ActiveAppControlsDescriptor,
  type ActiveAppActionResult,
  type ActiveScreenActionResult,
  type BeforeRadioPlaybackHandler,
  type DeviceControlContextValue,
} from "./context";

const VOLUME_STORAGE_KEY = "avatarmediki.deviceControl.volume";

type StoredVolumeState = {
  volumePercent: number;
  muted: boolean;
};

type InternalAppControls = {
  registration: ActiveAppControlsRegistration;
  token: symbol;
  sequence: number;
};

const SCREEN_ACTION_TOOL_PREFIX = "screen_action_";

const INITIAL_RADIO_STATE: RadioState = {
  selectedStationId: null,
  playbackState: "idle",
  errorMessage: null,
};

function clampVolume(value: number, fallback = DEFAULT_APP_VOLUME_PERCENT) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return fallback;
  return Math.min(100, Math.max(0, Math.round(numericValue)));
}

function safeRadioUrl(value: unknown, allowLocalPath = false) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (
    allowLocalPath &&
    /^\/radio-stations\/[a-z0-9._-]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.toString();
  } catch {
    return "";
  }
}

function stationFromSettings(value: unknown): RadioStation | null {
  if (!isRecord(value)) return null;
  const id = typeof value.id === "string" ? value.id.trim().slice(0, 64) : "";
  const name =
    typeof value.name === "string" ? value.name.trim().slice(0, 160) : "";
  const streamUrl = safeRadioUrl(value.streamUrl);
  if (!id || !name || !streamUrl) return null;
  return {
    id,
    name,
    description:
      typeof value.description === "string"
        ? value.description.trim().slice(0, 240)
        : "Live-Radio",
    logoSrc: safeRadioUrl(value.logoSrc, true),
    streamUrl,
    ...(typeof value.countryCode === "string"
      ? { countryCode: value.countryCode.trim().slice(0, 2) }
      : {}),
    ...(typeof value.country === "string"
      ? { country: value.country.trim().slice(0, 80) }
      : {}),
    ...(typeof value.state === "string"
      ? { state: value.state.trim().slice(0, 120) }
      : {}),
    ...(Array.isArray(value.tags)
      ? {
          tags: value.tags
            .filter((tag): tag is string => typeof tag === "string")
            .map((tag) => tag.trim().slice(0, 48))
            .filter(Boolean)
            .slice(0, 8),
        }
      : {}),
  };
}

function configuredRadioStations(radio: unknown): RadioStation[] {
  if (!isRecord(radio)) return [...RADIO_STATIONS];

  const suppliedStations = Array.isArray(radio.stations)
    ? radio.stations
        .map(stationFromSettings)
        .filter((station): station is RadioStation => Boolean(station))
    : [];
  const stationCatalog = suppliedStations.length
    ? suppliedStations
    : [...RADIO_STATIONS];
  const stationIds = radio.stationIds;
  if (!Array.isArray(stationIds)) return stationCatalog;

  const selectedIds = new Set<string>();
  const stations = stationIds.flatMap((stationId) => {
    if (typeof stationId !== "string" || selectedIds.has(stationId)) return [];
    const station = findRadioStation(stationId, stationCatalog);
    if (!station) return [];
    selectedIds.add(station.id);
    return [station];
  });

  return stations.length ? stations : [...RADIO_STATIONS];
}

function publicStation(station: RadioStation | null) {
  return station ? { id: station.id, name: station.name } : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function safeCapabilityId(value: string) {
  const normalized = value.trim().toLowerCase();
  return /^[a-z][a-z0-9_-]{0,31}$/.test(normalized) ? normalized : null;
}

function screenActionToolName(screenId: string, actionId: string) {
  return `${SCREEN_ACTION_TOOL_PREFIX}${screenId}_${actionId}`;
}

function registeredScreenActions(registration: ActiveAppControlsRegistration) {
  const screenId = safeCapabilityId(registration.id);
  if (!screenId) return [];
  const seen = new Set<string>();

  return (registration.actions || []).flatMap((action) => {
    const actionId = safeCapabilityId(action.id);
    if (!actionId || seen.has(actionId)) return [];
    const toolName = screenActionToolName(screenId, actionId);
    if (toolName.length > 64) return [];
    seen.add(actionId);
    return [{ ...action, id: actionId, toolName }];
  });
}

function sanitizeScreenValue(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    return value
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 240);
  }
  if (depth >= 4) return null;
  if (Array.isArray(value)) {
    return value
      .slice(0, 24)
      .map((entry) => sanitizeScreenValue(entry, depth + 1));
  }
  if (!isRecord(value)) return null;

  return Object.fromEntries(
    Object.entries(value)
      .slice(0, 40)
      .map(([key, entry]) => [
        key.slice(0, 64),
        sanitizeScreenValue(entry, depth + 1),
      ]),
  );
}

function currentScreenState(registration: ActiveAppControlsRegistration) {
  try {
    const state = registration.getState?.();
    if (!isRecord(state)) return null;
    return sanitizeScreenValue(state) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function activeControlsDescriptor(
  registration: ActiveAppControlsRegistration,
): ActiveAppControlsDescriptor {
  const relativeActions = (
    ["previous", "next", "previous_page", "next_page"] as const
  ).filter((action) => Boolean(registration[action]));
  const screenActions = registeredScreenActions(registration).map((action) => ({
    id: action.id,
    description: action.description.trim().slice(0, 240),
    endAssistantSession: action.endAssistantSession === true,
    parameters: action.parameters || EMPTY_SCREEN_ACTION_PARAMETERS,
    toolName: action.toolName,
  }));
  let navigation: ActiveAppNavigationState | null = null;
  if (registration.getNavigation) {
    try {
      navigation = sanitizeScreenValue(
        registration.getNavigation(),
      ) as ActiveAppNavigationState;
    } catch {
      navigation = null;
    }
  } else if (
    registration.previous ||
    registration.next ||
    registration.previous_page ||
    registration.next_page
  ) {
    navigation = {
      kind: "other",
      current: null,
      total: null,
      currentLabel: null,
      previousLabel: null,
      nextLabel: null,
      hasPrevious: Boolean(
        registration.previous || registration.previous_page,
      ),
      hasNext: Boolean(registration.next || registration.next_page),
      pageCurrent: null,
      pageTotal: null,
      hasPreviousPage: Boolean(registration.previous_page),
      hasNextPage: Boolean(registration.next_page),
    };
  }

  return {
    id: registration.id,
    label: registration.label,
    actions: [
      ...(registration.back ? ["back"] : []),
      ...relativeActions,
      ...screenActions.map((action) => action.id),
    ],
    screenActions,
    state: currentScreenState(registration),
    navigation,
  };
}

function descriptorSignature(descriptor: ActiveAppControlsDescriptor | null) {
  return JSON.stringify(descriptor);
}

function screenActionArguments(rawArguments: unknown) {
  let parsed = rawArguments;
  if (typeof rawArguments === "string") {
    try {
      parsed = JSON.parse(rawArguments);
    } catch {
      throw new Error("Die Bildschirmaktion enthält ungültige Argumente.");
    }
  }
  if (!isRecord(parsed)) {
    throw new Error(
      "Die Argumente der Bildschirmaktion müssen ein Objekt sein.",
    );
  }
  return parsed;
}

function readStoredVolume(): StoredVolumeState | null {
  if (typeof window === "undefined") return null;

  try {
    const rawValue = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (!rawValue) return null;
    const parsed = JSON.parse(rawValue) as Partial<StoredVolumeState>;
    const volumePercent = clampVolume(
      Number(parsed.volumePercent),
      DEFAULT_APP_VOLUME_PERCENT,
    );
    return {
      volumePercent,
      muted: Boolean(parsed.muted) || volumePercent === 0,
    };
  } catch {
    return null;
  }
}

function persistVolume(volumePercent: number, muted: boolean) {
  if (typeof window === "undefined") return false;

  try {
    window.localStorage.setItem(
      VOLUME_STORAGE_KEY,
      JSON.stringify({ volumePercent, muted }),
    );
    return true;
  } catch {
    return false;
  }
}

export function DeviceControlProvider({ children }: { children: ReactNode }) {
  const { data: deviceSettings } = useGetDeviceSettingsQuery();
  const [volumePercent, setVolumePercent] = useState(
    DEFAULT_APP_VOLUME_PERCENT,
  );
  const [isMuted, setIsMuted] = useState(false);
  const nativeVolume = typeof window !== "undefined" && window.avatarmedikiShell?.platform === "linux"
    ? window.avatarmedikiShell.volume : undefined;
  const [volumeScope, setVolumeScope] = useState<"app" | "system">(nativeVolume ? "system" : "app");
  const systemVolumeRef = useRef(Boolean(nativeVolume));
  const [volumeReady, setVolumeReady] = useState(!nativeVolume);
  const volumeReadyRef = useRef(!nativeVolume);
  const hadSystemVolume = useRef(false);
  const [volumeError, setVolumeError] = useState<string | null>(null);
  const volumeQueue = useRef<Promise<unknown>>(Promise.resolve());

  const volumePercentRef = useRef(DEFAULT_APP_VOLUME_PERCENT);
  const mutedRef = useRef(false);
  const lastAudibleVolumeRef = useRef(DEFAULT_APP_VOLUME_PERCENT);
  const audioRef = useRef<HTMLAudioElement>(null);
  const playAttemptRef = useRef(0);
  const beforeRadioPlaybackHandlersRef = useRef(
    new Set<BeforeRadioPlaybackHandler>(),
  );

  const [radioState, setRadioState] = useState<RadioState>(INITIAL_RADIO_STATE);
  const radioStateRef = useRef<RadioState>(INITIAL_RADIO_STATE);
  const [radioStations, setRadioStations] = useState<RadioStation[]>(() => [
    ...RADIO_STATIONS,
  ]);
  const radioStationsRef = useRef<RadioStation[]>([...RADIO_STATIONS]);

  const appControlsRegistryRef = useRef(new Map<symbol, InternalAppControls>());
  const activeAppControlsRef = useRef<InternalAppControls | null>(null);
  const appControlsSequenceRef = useRef(0);
  const activeAppControlsSignatureRef = useRef("null");
  const [activeAppControls, setActiveAppControls] =
    useState<ActiveAppControlsDescriptor | null>(null);

  const applyAudioVolume = useCallback(
    (nextVolumePercent: number, nextMuted: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.volume = getPlaybackVolumePercent(systemVolumeRef.current ? "system" : "app", nextVolumePercent, nextMuted, volumeReadyRef.current) / 100;
      audio.muted = systemVolumeRef.current ? !volumeReadyRef.current : nextMuted;
    },
    [],
  );

  const updateRadioState = useCallback((nextState: RadioState) => {
    radioStateRef.current = nextState;
    setRadioState(nextState);
  }, []);

  const registerBeforeRadioPlayback = useCallback(
    (handler: BeforeRadioPlaybackHandler) => {
      beforeRadioPlaybackHandlersRef.current.add(handler);
      return () => beforeRadioPlaybackHandlersRef.current.delete(handler);
    },
    [],
  );

  const updateRadioStations = useCallback((radio: unknown) => {
    const stations = configuredRadioStations(radio);
    if (
      stations.length === radioStationsRef.current.length &&
      stations.every(
        (station, index) => radioStationsRef.current[index]?.id === station.id,
      )
    ) {
      return;
    }
    radioStationsRef.current = stations;
    setRadioStations(stations);
  }, []);

  useEffect(() => {
    if (systemVolumeRef.current) {
      if (audioRef.current) audioRef.current.muted = true;
      return;
    }
    const storedVolume = readStoredVolume();
    if (!storedVolume) {
      applyAudioVolume(volumePercentRef.current, mutedRef.current);
      return;
    }

    volumePercentRef.current = storedVolume.volumePercent;
    mutedRef.current = storedVolume.muted;
    if (storedVolume.volumePercent > 0) {
      lastAudibleVolumeRef.current = storedVolume.volumePercent;
    }
    setVolumePercent(storedVolume.volumePercent);
    setIsMuted(storedVolume.muted);
    applyAudioVolume(storedVolume.volumePercent, storedVolume.muted);
  }, [applyAudioVolume]);

  useEffect(() => {
    if (deviceSettings?.radio) {
      updateRadioStations(deviceSettings.radio);
    }
  }, [deviceSettings?.radio, updateRadioStations]);

  useEffect(() => {
    const selectedStationId = radioStateRef.current.selectedStationId;
    if (
      !selectedStationId ||
      radioStations.some(({ id }) => id === selectedStationId)
    ) {
      return;
    }

    playAttemptRef.current += 1;
    audioRef.current?.pause();
    updateRadioState({
      selectedStationId: null,
      playbackState: "idle",
      errorMessage: "Der ausgewählte Sender ist nicht mehr verfügbar.",
    });
  }, [radioStations, updateRadioState]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      playAttemptRef.current += 1;
      audio?.pause();
      audio?.removeAttribute("src");
      audio?.load();
    };
  }, []);

  const acceptVolume = useCallback((percent: number, muted: boolean) => {
    volumePercentRef.current = percent;
    mutedRef.current = muted;
    if (percent > 0) lastAudibleVolumeRef.current = percent;
    setVolumePercent(percent);
    setIsMuted(muted);
    volumeReadyRef.current = true;
    setVolumeReady(true);
    setVolumeError(null);
    applyAudioVolume(percent, muted);
  }, [applyAudioVolume]);

  useEffect(() => {
    if (!nativeVolume) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const operation = volumeQueue.current.then(async () => {
        if (cancelled) return;
        const state = await nativeVolume.get();
        if (cancelled) return;
        if (!state.available) {
          if (hadSystemVolume.current) throw new Error("System volume unavailable");
          systemVolumeRef.current = false;
          setVolumeScope("app");
          const stored = readStoredVolume();
          acceptVolume(stored?.volumePercent ?? DEFAULT_APP_VOLUME_PERCENT, stored?.muted ?? false);
          return;
        }
        if (typeof state.percent !== "number" || !Number.isFinite(state.percent) || typeof state.muted !== "boolean") throw new Error("Invalid volume state");
        hadSystemVolume.current = true;
        systemVolumeRef.current = true;
        setVolumeScope("system");
        acceptVolume(clampVolume(state.percent), state.muted);
      });
      volumeQueue.current = operation.catch(() => {
        if (cancelled) return;
        if (!hadSystemVolume.current) {
          // No working system audio: retain the browser control, and retry discovery.
          if (systemVolumeRef.current) {
            systemVolumeRef.current = false;
            setVolumeScope("app");
            const stored = readStoredVolume();
            acceptVolume(stored?.volumePercent ?? DEFAULT_APP_VOLUME_PERCENT, stored?.muted ?? false);
          }
        } else {
          setVolumeError("Die Lautstärke ist gerade nicht erreichbar. Bitte versuche es erneut.");
        }
      });
      void volumeQueue.current.then(() => {
        if (!cancelled) timer = setTimeout(refresh, 1000);
      });
    };
    refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [nativeVolume, acceptVolume]);

  const commitVolume = useCallback((action: VolumeAction, requestedValue?: number): Promise<VolumeControlResult> => {
    const operation = volumeQueue.current.then(async (): Promise<VolumeControlResult> => {
      const previousVolumePercent = volumePercentRef.current;
      try {
        let percent = action === "set" ? clampVolume(requestedValue ?? previousVolumePercent)
          : action === "change" ? clampVolume(previousVolumePercent + (requestedValue ?? 0))
          : action === "unmute" ? previousVolumePercent || lastAudibleVolumeRef.current : previousVolumePercent;
        let muted = action === "mute" || percent === 0;
        if (systemVolumeRef.current && nativeVolume) {
          const state = await nativeVolume.apply({ action, ...(["set", "change"].includes(action) ? { value: requestedValue } : {}) });
          if (!state.available || typeof state.percent !== "number" || !Number.isFinite(state.percent) || typeof state.muted !== "boolean") throw new Error("Invalid volume state");
          percent = clampVolume(state.percent);
          muted = state.muted;
        }
        acceptVolume(percent, muted);
        const persisted = !systemVolumeRef.current && persistVolume(percent, muted);
        return { ok: true, action, previousVolumePercent, volumePercent: percent,
          effectiveVolumePercent: muted ? 0 : percent, muted, persisted,
          message: muted ? "Der Ton ist jetzt stummgeschaltet." : `Die Lautstärke beträgt jetzt ${percent} Prozent.` };
      } catch {
        const message = "Die Lautstärke konnte nicht geändert werden. Bitte versuche es erneut.";
        setVolumeError(message);
        return { ok: false, action, error: { code: "unavailable", message } };
      }
    });
    volumeQueue.current = operation;
    return operation;
  }, [nativeVolume, acceptVolume]);
  const setVolume = useCallback((percent: number) => commitVolume("set", percent), [commitVolume]);
  const changeVolume = useCallback((amount: number) => commitVolume("change", amount), [commitVolume]);
  const mute = useCallback(() => commitVolume("mute"), [commitVolume]);
  const unmute = useCallback(() => commitVolume("unmute"), [commitVolume]);

  const startRadioInternal = useCallback(
    async (
      stationId: string,
      action: "start" | RelativeAppAction,
    ): Promise<RadioControlResult> => {
      const station = radioStationsRef.current.find(
        (candidate) => candidate.id === stationId,
      );
      if (!station) {
        return {
          ok: false,
          action,
          station: null,
          error: {
            code: "not_found",
            message: "Dieser Radiosender ist nicht freigegeben.",
          },
        };
      }

      const audio = audioRef.current;
      if (!audio) {
        return {
          ok: false,
          action,
          station: publicStation(station),
          error: {
            code: "unavailable",
            message: "Das Radio ist gerade nicht verfügbar.",
          },
        };
      }

      try {
        for (const handler of beforeRadioPlaybackHandlersRef.current) {
          await handler();
        }
      } catch {
        const errorMessage =
          "Die andere Audiowiedergabe konnte nicht gestoppt werden. Versuche es bitte noch einmal.";
        updateRadioState({
          selectedStationId: station.id,
          playbackState: "error",
          errorMessage,
        });
        return {
          ok: false,
          action,
          station: publicStation(station),
          error: {
            code: "unavailable",
            message: errorMessage,
          },
        };
      }

      const playAttempt = playAttemptRef.current + 1;
      playAttemptRef.current = playAttempt;
      updateRadioState({
        selectedStationId: station.id,
        playbackState: "loading",
        errorMessage: null,
      });

      if (audio.getAttribute("src") !== station.streamUrl) {
        audio.pause();
        audio.src = station.streamUrl;
        audio.load();
      }
      applyAudioVolume(volumePercentRef.current, mutedRef.current);

      try {
        await audio.play();
        if (playAttemptRef.current !== playAttempt) {
          audio.pause();
          return {
            ok: false,
            action,
            station: publicStation(station),
            error: {
              code: "unavailable",
              message:
                "Zwischenzeitlich wurde ein anderer Radiobefehl ausgeführt.",
            },
          };
        }

        updateRadioState({
          selectedStationId: station.id,
          playbackState: "playing",
          errorMessage: null,
        });
        return {
          ok: true,
          action,
          station: publicStation(station),
          playbackState: "playing",
          message: `${station.name} läuft jetzt.`,
        };
      } catch {
        if (playAttemptRef.current !== playAttempt) {
          return {
            ok: false,
            action,
            station: publicStation(station),
            error: {
              code: "unavailable",
              message:
                "Zwischenzeitlich wurde ein anderer Radiobefehl ausgeführt.",
            },
          };
        }

        const errorMessage =
          "Der Sender konnte nicht gestartet werden. Versuche es bitte noch einmal.";
        updateRadioState({
          selectedStationId: station.id,
          playbackState: "error",
          errorMessage,
        });
        return {
          ok: false,
          action,
          station: publicStation(station),
          error: { code: "playback_failed", message: errorMessage },
        };
      }
    },
    [applyAudioVolume, updateRadioState],
  );

  const startRadio = useCallback(
    (stationId: string) => startRadioInternal(stationId, "start"),
    [startRadioInternal],
  );

  const stopRadio = useCallback((): RadioControlResult => {
    playAttemptRef.current += 1;
    audioRef.current?.pause();
    const station = findRadioStation(
      radioStateRef.current.selectedStationId,
      radioStationsRef.current,
    );
    const playbackState: RadioPlaybackState = station ? "paused" : "idle";
    updateRadioState({
      selectedStationId: station?.id || null,
      playbackState,
      errorMessage: null,
    });

    return {
      ok: true,
      action: "stop",
      station: publicStation(station),
      playbackState,
      message: station
        ? `${station.name} wurde gestoppt.`
        : "Das Radio ist bereits gestoppt.",
    };
  }, [updateRadioState]);

  const changeRadioStation = useCallback(
    (direction: RelativeAppAction) => {
      const stations = radioStationsRef.current;
      if (!stations.length) {
        return Promise.resolve({
          ok: false as const,
          action: direction,
          station: null,
          error: {
            code: "unavailable" as const,
            message: "Es sind keine Radiosender freigegeben.",
          },
        });
      }
      const selectedStationId = radioStateRef.current.selectedStationId;
      const currentIndex = stations.findIndex(
        (station) => station.id === selectedStationId,
      );
      const nextIndex =
        currentIndex < 0
          ? direction === "next"
            ? 0
            : stations.length - 1
          : (currentIndex + (direction === "next" ? 1 : -1) + stations.length) %
            stations.length;

      return startRadioInternal(stations[nextIndex].id, direction);
    },
    [startRadioInternal],
  );

  const publishActiveAppControls = useCallback(() => {
    const registrations = [...appControlsRegistryRef.current.values()];
    const next =
      registrations.sort((left, right) => {
        const priorityDifference =
          (right.registration.priority || 0) -
          (left.registration.priority || 0);
        return priorityDifference || right.sequence - left.sequence;
      })[0] || null;
    activeAppControlsRef.current = next;
    const descriptor = next
      ? activeControlsDescriptor(next.registration)
      : null;
    const signature = descriptorSignature(descriptor);
    if (signature === activeAppControlsSignatureRef.current) return;
    activeAppControlsSignatureRef.current = signature;
    setActiveAppControls(descriptor);
  }, []);

  const registerActiveAppControls = useCallback(
    (registration: ActiveAppControlsRegistration) => {
      const token = Symbol(registration.id);
      const sequence = ++appControlsSequenceRef.current;
      appControlsRegistryRef.current.set(token, {
        registration,
        token,
        sequence,
      });
      publishActiveAppControls();

      return {
        update: (nextRegistration: ActiveAppControlsRegistration) => {
          const current = appControlsRegistryRef.current.get(token);
          if (!current) return;
          current.registration = nextRegistration;
          publishActiveAppControls();
        },
        unregister: () => {
          if (!appControlsRegistryRef.current.delete(token)) return;
          publishActiveAppControls();
        },
      };
    },
    [publishActiveAppControls],
  );

  const executeActiveAppAction = useCallback(
    async (action: RelativeAppAction): Promise<ActiveAppActionResult> => {
      const activeRegistration = activeAppControlsRef.current;
      if (!activeRegistration) {
        return {
          ok: false,
          action,
          appId: null,
          appLabel: null,
          error: {
            code: "no_active_app",
            message:
              "Die aktuell geöffnete Ansicht unterstützt diese Aktion nicht.",
          },
        };
      }

      const registration = activeRegistration.registration;

      const handler = registration[action];
      if (!handler) {
        return {
          ok: false,
          action,
          appId: registration.id,
          appLabel: registration.label,
          error: {
            code: "unsupported",
            message: `${registration.label} unterstützt diese Aktion nicht.`,
          },
        };
      }

      try {
        const result = await handler();
        publishActiveAppControls();
        if (result.ok === false) {
          return {
            ok: false,
            action,
            appId: registration.id,
            appLabel: registration.label,
            error: {
              code: result.error.code || "failed",
              message: result.error.message,
            },
          };
        }

        return {
          ok: true,
          action,
          appId: registration.id,
          appLabel: registration.label,
          message: result.message,
          ...(result.state ? { state: result.state } : {}),
        };
      } catch {
        return {
          ok: false,
          action,
          appId: registration.id,
          appLabel: registration.label,
          error: {
            code: "failed",
            message: "Die Aktion konnte nicht ausgeführt werden.",
          },
        };
      }
    },
    [publishActiveAppControls],
  );

  const getActiveAppState = useCallback(() => {
    const registration = activeAppControlsRef.current?.registration;
    return registration ? currentScreenState(registration) : null;
  }, []);

  const executeActiveAppBack = useCallback(async () => {
    const activeRegistration = activeAppControlsRef.current;
    const registration = activeRegistration?.registration;
    if (!registration?.back) return null;

    try {
      const result = await registration.back();
      publishActiveAppControls();
      if (result.ok === false) {
        return {
          ok: false as const,
          appId: registration.id,
          appLabel: registration.label,
          error: {
            code: result.error.code || "failed",
            message: result.error.message,
          },
        };
      }
      return {
        ok: true as const,
        appId: registration.id,
        appLabel: registration.label,
        message: result.message,
        ...(result.state ? { state: result.state } : {}),
      };
    } catch {
      return {
        ok: false as const,
        appId: registration.id,
        appLabel: registration.label,
        error: {
          code: "failed",
          message: "Die vorherige Ansicht konnte nicht geöffnet werden.",
        },
      };
    }
  }, [publishActiveAppControls]);

  const executeActiveScreenTool = useCallback(
    async (
      toolName: string,
      rawArguments: unknown,
    ): Promise<ActiveScreenActionResult | null> => {
      const activeRegistration = activeAppControlsRef.current;
      if (!activeRegistration) return null;
      const registration = activeRegistration.registration;
      const action = registeredScreenActions(registration).find(
        (candidate) => candidate.toolName === toolName,
      );
      if (!action) return null;

      const state = () => currentScreenState(registration);
      try {
        const args = screenActionArguments(rawArguments);
        const parameters = action.parameters || EMPTY_SCREEN_ACTION_PARAMETERS;
        const allowedKeys = Object.keys(parameters.properties);
        const actualKeys = Object.keys(args);
        if (
          actualKeys.some((key) => !allowedKeys.includes(key)) ||
          parameters.required.some((key) => !Object.hasOwn(args, key))
        ) {
          throw new Error(
            "Die Argumente der Bildschirmaktion sind nicht erlaubt.",
          );
        }
        const parsedArgs = action.parseArguments
          ? action.parseArguments(args)
          : args;
        const result = await action.execute(parsedArgs);
        publishActiveAppControls();
        if (result.ok === false) {
          return {
            ok: false,
            action: action.id,
            appId: registration.id,
            appLabel: registration.label,
            error: {
              code: result.error.code || "failed",
              message: result.error.message,
            },
            state: state(),
            endAssistantSession: action.endAssistantSession === true,
          };
        }
        return {
          ok: true,
          action: action.id,
          appId: registration.id,
          appLabel: registration.label,
          message: result.message,
          state: state(),
          endAssistantSession: action.endAssistantSession === true,
        };
      } catch (error) {
        return {
          ok: false,
          action: action.id,
          appId: registration.id,
          appLabel: registration.label,
          error: {
            code: "invalid_arguments",
            message:
              error instanceof Error
                ? error.message
                : "Die Bildschirmaktion konnte nicht ausgeführt werden.",
          },
          state: state(),
          endAssistantSession: action.endAssistantSession === true,
        };
      }
    },
    [publishActiveAppControls],
  );

  const selectedRadioStation = useMemo(
    () => findRadioStation(radioState.selectedStationId, radioStations),
    [radioState.selectedStationId, radioStations],
  );
  const effectiveVolumePercent = isMuted ? 0 : volumePercent;

  const playbackVolumePercent = getPlaybackVolumePercent(volumeScope, volumePercent, isMuted, volumeReady);

  const value = useMemo<DeviceControlContextValue>(
    () => ({
      volumePercent,
      effectiveVolumePercent,
      playbackVolumePercent,
      volumeScope,
      volumeError,
      isMuted,
      setVolume,
      changeVolume,
      mute,
      unmute,
      radioState,
      radioStations,
      selectedRadioStation,
      startRadio,
      stopRadio,
      changeRadioStation,
      registerBeforeRadioPlayback,
      activeAppControls,
      executeActiveAppAction,
      executeActiveAppBack,
      registerActiveAppControls,
      getActiveAppState,
      executeActiveScreenTool,
    }),
    [
      activeAppControls,
      changeRadioStation,
      changeVolume,
      effectiveVolumePercent,
      playbackVolumePercent,
      volumeScope,
      volumeError,
      executeActiveAppAction,
      executeActiveAppBack,
      executeActiveScreenTool,
      getActiveAppState,
      isMuted,
      mute,
      radioState,
      radioStations,
      registerBeforeRadioPlayback,
      registerActiveAppControls,
      selectedRadioStation,
      setVolume,
      startRadio,
      stopRadio,
      unmute,
      volumePercent,
    ],
  );

  return (
    <DeviceControlContext.Provider value={value}>
      {children}
      <audio
        ref={audioRef}
        preload="none"
        hidden
        onEnded={() => {
          const current = radioStateRef.current;
          updateRadioState({
            ...current,
            playbackState: current.selectedStationId ? "paused" : "idle",
          });
        }}
        onError={() => {
          if (!audioRef.current?.getAttribute("src")) return;
          const current = radioStateRef.current;
          updateRadioState({
            ...current,
            playbackState: "error",
            errorMessage:
              "Der Sender ist gerade nicht erreichbar. Wähle bitte einen anderen Sender.",
          });
        }}
      />
    </DeviceControlContext.Provider>
  );
}
