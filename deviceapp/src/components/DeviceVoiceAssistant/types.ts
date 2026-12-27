import type { DeviceStatus } from "./deviceStatus";
export const DEVICE_ASSISTANT_TOOL_NAMES = [
  "navigate_to_view",
  "go_back",
  "control_current_app",
  "get_current_context",
  "get_device_capabilities",
  "get_medication_plan",
  "get_weather",
  "get_device_status",
  "set_screen_brightness",
  "control_spotify",
  "start_radio",
  "stop_radio",
  "set_global_volume",
  "get_audio_status",
  "start_call",
  "end_call",
] as const;

export type DeviceAssistantToolName =
  (typeof DEVICE_ASSISTANT_TOOL_NAMES)[number];

export const NAVIGABLE_VIEW_IDS = [
  "home",
  "main_menu",
  "scenarios",
  "medication_plan",
  "medication_station",
  "weather",
  "home_assistant",
  "reader",
  "scanner",
  "photos",
  "picture_quiz",
  "word_guess",
  "sudoku",
  "photo_hunt",
  "painting",
  "calendar",
  "providers",
  "activation",
  "movement",
  "gait",
  "biography",
  "radio",
  "news",
  "spotify",
  "music_making",
  "youtube",
  "whatsapp",
  "tv_guide",
  "kitchen",
  "outfit",
  "departures",
  "instructions",
  "meal_plan",
  "guide",
  "clock",
  "brightness",
  "medication_intake",
  "fall_detection",
  "call",
  "settings",
] as const;

export type NavigableViewId = (typeof NAVIGABLE_VIEW_IDS)[number];
export type CurrentViewId = NavigableViewId | "unknown";

export type DeviceAssistantView = {
  id: CurrentViewId;
  label: string;
  /** Only allowlisted routes are included. Unknown URLs are never exposed. */
  path: string | null;
};

export type MedicationStatus =
  | "taken"
  | "due"
  | "upcoming"
  | "overdue"
  | "missed"
  | "unknown";

/** A deliberately small, display-safe projection of a calendar entry. */
export type MedicationDoseDto = {
  name: string;
  scheduledAt: string | null;
  scheduledTime: string | null;
  timeCategory: string | null;
  dose: string | null;
  dosageForm: string | null;
  instruction: string | null;
  emptyStomach: boolean | null;
  status: MedicationStatus;
};

export type MedicationPlanSummary = {
  total: number;
  taken: number;
  due: number;
  upcoming: number;
  overdue: number;
  missed: number;
  unknown: number;
};

export type MedicationPlanDto = {
  date: string;
  dateLabel: string;
  entries: MedicationDoseDto[];
  summary: MedicationPlanSummary;
};

export type WeatherSnapshot = {
  location: string;
  observedAt: string | null;
  temperatureC: number | null;
  feelsLikeC: number | null;
  description: string | null;
  humidityPercent: number | null;
  windKmh: number | null;
};

export type DeviceStateDto = {
  cameraActive: boolean;
  medicationIntakeActive: boolean;
  notificationStatus: string | null;
  notificationTitle: string | null;
};

export const RELATIVE_APP_ACTIONS = [
  "next",
  "previous",
  "next_page",
  "previous_page",
] as const;
export type RelativeAppAction = (typeof RELATIVE_APP_ACTIONS)[number];

export const GLOBAL_VOLUME_MODES = [
  "set",
  "increase",
  "decrease",
  "mute",
  "unmute",
] as const;
export type GlobalVolumeMode = (typeof GLOBAL_VOLUME_MODES)[number];

export type ActiveApplicationDto = {
  id: string | null;
  label: string | null;
  actions: string[];
  state: Record<string, unknown> | null;
  navigation: {
    kind: string;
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
  } | null;
};

export type AudioStateDto = {
  volumePercent: number;
  muted: boolean;
  radio: {
    stationId: string | null;
    stationName: string | null;
    playbackState: "idle" | "loading" | "playing" | "paused" | "error";
  };
};

export type CallStateDto = {
  phase: string;
  contactName: string | null;
};

/**
 * Privacy-minimised session context. Raw patient, device and calendar objects
 * intentionally cannot be attached to this type.
 */
export type DeviceAssistantContextSnapshot = {
  currentView: DeviceAssistantView;
  localDate: string;
  localTime: string;
  weatherLocation: string | null;
  /** Display names of the call contacts configured for this paired device. */
  callContactNames: string[];
  deviceState: DeviceStateDto;
  activeApplication: ActiveApplicationDto;
  audio: AudioStateDto;
  call: CallStateDto;
  medicationPlan: MedicationPlanDto;
};

export type NavigateToViewArgs = { view: NavigableViewId };
export type GoBackArgs = Record<string, never>;
export type ControlCurrentAppArgs = { action: RelativeAppAction };
export type GetCurrentContextArgs = Record<string, never>;
export type GetDeviceCapabilitiesArgs = Record<string, never>;
export type GetMedicationPlanArgs = Record<string, never>;
export type GetWeatherArgs = { location: string | null };
export type StartRadioArgs = { station_id: string };
export type StopRadioArgs = Record<string, never>;
export type SetGlobalVolumeArgs = {
  mode: GlobalVolumeMode;
  percent: number | null;
};
export type GetAudioStatusArgs = Record<string, never>;
export type StartCallArgs = { contact_id: string };
export type EndCallArgs = Record<string, never>;

export type SpotifyControlAction = "resume" | "pause" | "next" | "previous";
export type DeviceAssistantToolCall =
  | { name: "get_device_status"; arguments: Record<string, never> }
  | { name: "set_screen_brightness"; arguments: { percent: number } }
  | { name: "control_spotify"; arguments: { action: SpotifyControlAction } }
  | {
      name: "navigate_to_view";
      arguments: NavigateToViewArgs;
    }
  | {
      name: "go_back";
      arguments: GoBackArgs;
    }
  | {
      name: "control_current_app";
      arguments: ControlCurrentAppArgs;
    }
  | {
      name: "get_current_context";
      arguments: GetCurrentContextArgs;
    }
  | {
      name: "get_device_capabilities";
      arguments: GetDeviceCapabilitiesArgs;
    }
  | {
      name: "get_medication_plan";
      arguments: GetMedicationPlanArgs;
    }
  | {
      name: "get_weather";
      arguments: GetWeatherArgs;
    }
  | {
      name: "start_radio";
      arguments: StartRadioArgs;
    }
  | {
      name: "stop_radio";
      arguments: StopRadioArgs;
    }
  | {
      name: "set_global_volume";
      arguments: SetGlobalVolumeArgs;
    }
  | {
      name: "get_audio_status";
      arguments: GetAudioStatusArgs;
    }
  | {
      name: "start_call";
      arguments: StartCallArgs;
    }
  | {
      name: "end_call";
      arguments: EndCallArgs;
    };

export type ToolErrorCode =
  | "invalid_arguments"
  | "not_allowed"
  | "not_found"
  | "not_active"
  | "not_supported"
  | "no_active_app"
  | "unsupported"
  | "playback_failed"
  | "unavailable"
  | "failed";

export type ToolFailure<Name extends DeviceAssistantToolName> = {
  ok: false;
  tool: Name;
  error: {
    code: ToolErrorCode;
    message: string;
  };
};

export type NavigateToViewResult =
  | {
      ok: true;
      tool: "navigate_to_view";
      view: DeviceAssistantView & { id: NavigableViewId; path: string };
    }
  | ToolFailure<"navigate_to_view">;

export type GoBackResult =
  | {
      ok: true;
      tool: "go_back";
      view: DeviceAssistantView;
    }
  | ToolFailure<"go_back">;

export type ControlCurrentAppResult =
  | {
      ok: true;
      tool: "control_current_app";
      action: RelativeAppAction;
      application: { id: string; label: string };
      message: string;
      state: Record<string, unknown> | null;
    }
  | ToolFailure<"control_current_app">;

export type GetCurrentContextResult =
  | {
      ok: true;
      tool: "get_current_context";
      context: DeviceAssistantContextSnapshot;
    }
  | ToolFailure<"get_current_context">;

export type GetDeviceCapabilitiesResult =
  | {
      ok: true;
      tool: "get_device_capabilities";
      tools: DeviceAssistantToolName[];
      navigableViews: NavigableViewId[];
      currentApplication: ActiveApplicationDto | null;
      currentApplicationState: Record<string, unknown> | null;
      radioStations: Array<{ id: string; name: string }>;
      callContacts: Array<{ name: string }>;
      volumeScope: "app" | "system";
    }
  | ToolFailure<"get_device_capabilities">;

export type GetMedicationPlanResult =
  | {
      ok: true;
      tool: "get_medication_plan";
      medicationPlan: MedicationPlanDto;
    }
  | ToolFailure<"get_medication_plan">;

export type GetWeatherResult =
  | {
      ok: true;
      tool: "get_weather";
      weather: WeatherSnapshot;
    }
  | ToolFailure<"get_weather">;

export type StartRadioResult =
  | {
      ok: true;
      tool: "start_radio";
      station: { id: string; name: string } | null;
      playbackState: AudioStateDto["radio"]["playbackState"];
      message: string;
    }
  | ToolFailure<"start_radio">;

export type StopRadioResult =
  | {
      ok: true;
      tool: "stop_radio";
      station: { id: string; name: string } | null;
      playbackState: AudioStateDto["radio"]["playbackState"];
      message: string;
    }
  | ToolFailure<"stop_radio">;

export type SetGlobalVolumeResult =
  | {
      ok: true;
      tool: "set_global_volume";
      scope: "app" | "system";
      volumePercent: number;
      effectiveVolumePercent: number;
      muted: boolean;
      message: string;
    }
  | ToolFailure<"set_global_volume">;

export type GetAudioStatusResult =
  | {
      ok: true;
      tool: "get_audio_status";
      audio: AudioStateDto;
      call: CallStateDto;
      scope: "app" | "system";
    }
  | ToolFailure<"get_audio_status">;

export type StartCallResult =
  | {
      ok: true;
      tool: "start_call";
      contact: { id: string; name: string };
      status: "starting";
    }
  | ToolFailure<"start_call">;

export type EndCallResult =
  | {
      ok: true;
      tool: "end_call";
      status: "ended" | "declined";
    }
  | ToolFailure<"end_call">;

export type GetDeviceStatusResult = { ok: true; tool: "get_device_status"; status: DeviceStatus } | ToolFailure<"get_device_status">;
export type SetScreenBrightnessResult = { ok: true; tool: "set_screen_brightness"; percent: number } | ToolFailure<"set_screen_brightness">;
export type ControlSpotifyResult = { ok: true; tool: "control_spotify"; message: string } | ToolFailure<"control_spotify">;

export type DeviceAssistantToolResult =
  | GetDeviceStatusResult
  | SetScreenBrightnessResult
  | ControlSpotifyResult
  | NavigateToViewResult
  | GoBackResult
  | ControlCurrentAppResult
  | GetCurrentContextResult
  | GetDeviceCapabilitiesResult
  | GetMedicationPlanResult
  | GetWeatherResult
  | StartRadioResult
  | StopRadioResult
  | SetGlobalVolumeResult
  | GetAudioStatusResult
  | StartCallResult
  | EndCallResult;

export type StrictObjectJsonSchema = {
  type: "object";
  properties: Record<string, unknown>;
  required: readonly string[];
  additionalProperties: false;
};

export type StrictRealtimeFunctionTool<
  Name extends DeviceAssistantToolName = DeviceAssistantToolName,
> = {
  type: "function";
  name: Name;
  description: string;
  parameters: StrictObjectJsonSchema;
};
