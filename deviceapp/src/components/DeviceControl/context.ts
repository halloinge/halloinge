import { createContext, useContext, useEffect, useRef } from "react";

export const DEFAULT_APP_VOLUME_PERCENT = 60;

export type RadioStation = {
  id: string;
  name: string;
  shortName?: string;
  description: string;
  logoSrc: string;
  streamUrl: string;
  countryCode?: string;
  country?: string;
  state?: string;
  tags?: string[];
};

export const RADIO_STATIONS: readonly RadioStation[] = [
  {
    id: "deutschlandfunk",
    name: "Deutschlandfunk",
    shortName: "DLF",
    description: "Nachrichten und Wissen",
    logoSrc: "/radio-stations/deutschlandfunk.png",
    streamUrl:
      "https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3?aggregator=web",
  },
  {
    id: "deutschlandfunk-kultur",
    name: "DLF Kultur",
    shortName: "Kultur",
    description: "Kultur und Musik",
    logoSrc: "/radio-stations/deutschlandfunk-kultur.png",
    streamUrl:
      "https://st02.sslstream.dlf.de/dlf/02/128/mp3/stream.mp3?aggregator=web",
  },
  {
    id: "wdr-2",
    name: "WDR 2",
    shortName: "WDR 2",
    description: "Musik und Region",
    logoSrc: "/radio-stations/wdr-2.png",
    streamUrl:
      "https://wdr-wdr2-rheinland.icecastssl.wdr.de/wdr/wdr2/rheinland/mp3/128/stream.mp3",
  },
];

export type RadioStationId = string;
export type RadioPlaybackState =
  "idle" | "loading" | "playing" | "paused" | "error";
export type RelativeAppAction =
  | "next"
  | "previous"
  | "next_page"
  | "previous_page";

export type ScreenActionParameters = {
  type: "object";
  properties: Record<string, unknown>;
  required: readonly string[];
  additionalProperties: false;
};

export const EMPTY_SCREEN_ACTION_PARAMETERS: ScreenActionParameters = {
  type: "object",
  properties: {},
  required: [],
  additionalProperties: false,
};

export type RadioState = {
  selectedStationId: RadioStationId | null;
  playbackState: RadioPlaybackState;
  errorMessage: string | null;
};

export type VolumeAction = "set" | "change" | "mute" | "unmute";
export type VolumeControlResult = {
  ok: true;
  action: VolumeAction;
  previousVolumePercent: number;
  volumePercent: number;
  effectiveVolumePercent: number;
  muted: boolean;
  persisted: boolean;
  message: string;
} | { ok: false; action: VolumeAction; error: { code: "unavailable"; message: string } };

export type RadioControlResult =
  | {
      ok: true;
      action: "start" | "stop" | RelativeAppAction;
      station: Pick<RadioStation, "id" | "name"> | null;
      playbackState: RadioPlaybackState;
      message: string;
    }
  | {
      ok: false;
      action: "start" | "stop" | RelativeAppAction;
      station: Pick<RadioStation, "id" | "name"> | null;
      error: {
        code: "not_found" | "unavailable" | "playback_failed";
        message: string;
      };
    };

export type RegisteredAppActionResult =
  | {
      ok?: true;
      message: string;
      state?: Record<string, unknown>;
    }
  | {
      ok: false;
      error: {
        code?: string;
        message: string;
      };
    };

type RegisteredAppActionHandler = () =>
  RegisteredAppActionResult | Promise<RegisteredAppActionResult>;

type RegisteredScreenActionHandler = (
  args: Record<string, unknown>,
) => RegisteredAppActionResult | Promise<RegisteredAppActionResult>;

export type RegisteredScreenAction = {
  id: string;
  description: string;
  /** End voice capture before an action starts call, camera, or media audio. */
  endAssistantSession?: boolean;
  parameters?: ScreenActionParameters;
  parseArguments?: (args: Record<string, unknown>) => Record<string, unknown>;
  execute: RegisteredScreenActionHandler;
};

export type ActiveAppNavigationState = {
  kind: "item" | "page" | "date" | "step" | "track" | "field" | "other";
  current: number | null;
  total: number | null;
  currentLabel: string | null;
  previousLabel: string | null;
  nextLabel: string | null;
  hasPrevious: boolean;
  hasNext: boolean;
  pageCurrent?: number | null;
  pageTotal?: number | null;
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
};

export type ActiveAppControlsRegistration = {
  id: string;
  label: string;
  priority?: number;
  back?: RegisteredAppActionHandler;
  next?: RegisteredAppActionHandler;
  previous?: RegisteredAppActionHandler;
  next_page?: RegisteredAppActionHandler;
  previous_page?: RegisteredAppActionHandler;
  actions?: readonly RegisteredScreenAction[];
  getState?: () => Record<string, unknown>;
  getNavigation?: () => ActiveAppNavigationState;
};

export type ActiveScreenActionDescriptor = {
  id: string;
  description: string;
  endAssistantSession: boolean;
  parameters: ScreenActionParameters;
  toolName: string;
};

export type ActiveAppControlsDescriptor = {
  id: string;
  label: string;
  actions: string[];
  screenActions: ActiveScreenActionDescriptor[];
  state: Record<string, unknown> | null;
  navigation: ActiveAppNavigationState | null;
};

export type ActiveAppActionResult =
  | {
      ok: true;
      action: RelativeAppAction;
      appId: string;
      appLabel: string;
      message: string;
      state?: Record<string, unknown>;
    }
  | {
      ok: false;
      action: RelativeAppAction;
      appId: string | null;
      appLabel: string | null;
      error: {
        code: "no_active_app" | "unsupported" | "failed" | string;
        message: string;
      };
    };

export type ActiveAppBackResult =
  | {
      ok: true;
      appId: string;
      appLabel: string;
      message: string;
      state?: Record<string, unknown>;
    }
  | {
      ok: false;
      appId: string;
      appLabel: string;
      error: { code: string; message: string };
    };

export type ActiveScreenActionResult =
  | {
      ok: true;
      action: string;
      appId: string;
      appLabel: string;
      message: string;
      state: Record<string, unknown> | null;
      endAssistantSession: boolean;
    }
  | {
      ok: false;
      action: string;
      appId: string;
      appLabel: string;
      error: { code: string; message: string };
      state: Record<string, unknown> | null;
      endAssistantSession: boolean;
    };

type ActiveAppControlsHandle = {
  update: (registration: ActiveAppControlsRegistration) => void;
  unregister: () => void;
};

export type BeforeRadioPlaybackHandler = () => void | Promise<void>;

export type DeviceControlContextValue = {
  volumePercent: number;
  effectiveVolumePercent: number;
  isMuted: boolean;
  playbackVolumePercent: number;
  volumeScope: "app" | "system";
  volumeError: string | null;
  setVolume: (volumePercent: number) => Promise<VolumeControlResult>;
  changeVolume: (amount: number) => Promise<VolumeControlResult>;
  mute: () => Promise<VolumeControlResult>;
  unmute: () => Promise<VolumeControlResult>;
  radioState: RadioState;
  radioStations: RadioStation[];
  selectedRadioStation: RadioStation | null;
  startRadio: (stationId: string) => Promise<RadioControlResult>;
  stopRadio: () => RadioControlResult;
  changeRadioStation: (
    direction: RelativeAppAction,
  ) => Promise<RadioControlResult>;
  registerBeforeRadioPlayback: (
    handler: BeforeRadioPlaybackHandler,
  ) => () => void;
  activeAppControls: ActiveAppControlsDescriptor | null;
  executeActiveAppAction: (
    action: RelativeAppAction,
  ) => Promise<ActiveAppActionResult>;
  executeActiveAppBack: () => Promise<ActiveAppBackResult | null>;
  registerActiveAppControls: (
    registration: ActiveAppControlsRegistration,
  ) => ActiveAppControlsHandle;
  getActiveAppState: () => Record<string, unknown> | null;
  executeActiveScreenTool: (
    toolName: string,
    rawArguments: unknown,
  ) => Promise<ActiveScreenActionResult | null>;
};

export const DeviceControlContext = createContext<DeviceControlContextValue | null>(
  null,
);

export function findRadioStation(
  stationId: string | null | undefined,
  stations: readonly RadioStation[] = RADIO_STATIONS,
) {
  return stations.find((station) => station.id === stationId) || null;
}

export function useDeviceControl() {
  const context = useContext(DeviceControlContext);
  if (!context) {
    throw new Error(
      "useDeviceControl muss innerhalb eines DeviceControlProvider verwendet werden.",
    );
  }
  return context;
}

export function useRegisterActiveAppControls(
  registration: ActiveAppControlsRegistration,
  enabled = true,
) {
  const { registerActiveAppControls } = useDeviceControl();
  const registrationRef = useRef(registration);
  const handleRef = useRef<ActiveAppControlsHandle | null>(null);
  registrationRef.current = registration;

  useEffect(() => {
    if (!enabled) {
      handleRef.current = null;
      return;
    }

    const handle = registerActiveAppControls(registrationRef.current);
    handleRef.current = handle;
    return () => {
      handle.unregister();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [
    enabled,
    registerActiveAppControls,
    registration.id,
    registration.priority,
  ]);

  useEffect(() => {
    if (enabled) handleRef.current?.update(registrationRef.current);
  });
}
