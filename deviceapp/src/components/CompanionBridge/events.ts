export const COMPANION_WEATHER_LOCATION_CHANGED_EVENT =
  "avatarmediki:companion-weather-location-changed";
export const COMPANION_PHOTOS_REFRESH_EVENT =
  "avatarmediki:companion-photos-refresh";
export const COMPANION_SCENARIO_START_EVENT =
  "avatarmediki:companion-scenario-start";
export const COMPANION_SCENARIO_CONFIRM_INTAKE_EVENT =
  "avatarmediki:companion-scenario-confirm-intake";
export const COMPANION_SCENARIO_STATE_EVENT =
  "avatarmediki:companion-scenario-state";

export type CompanionWeatherLocationChangedDetail = {
  location: string;
};

export type CompanionPhotosRefreshDetail = {
  revision: string | number | null;
};

export type CompanionScenarioId =
  | "scenario1"
  | "scenario2"
  | "scenario3"
  | "scenario4"
  | "scenario5"
  | "scenario6"
  | "scenario7";

export type CompanionScenarioStartDetail = {
  scenarioId: CompanionScenarioId;
  delayed: boolean;
  handled: boolean;
};

export type CompanionScenarioConfirmIntakeDetail = {
  handled: boolean;
};

export type CompanionScenarioState = {
  activeScenario: CompanionScenarioId | null;
  title: string | null;
  phase: "idle" | "scheduled" | "running" | "completed" | "failed";
  statusItems: string[];
  delayEnabled: boolean;
  cameraEnabled: boolean;
  scanning: boolean;
  processing: boolean;
  capturedFrames: number;
  canConfirmIntake: boolean;
  detection: {
    mode: "intake" | "fall" | "whatDoYouSee";
    run: {
      id: string;
      flow: string;
      trigger: string;
      startedAt: string;
    } | null;
    result: Record<string, unknown> | null;
    logs: Array<{
      id: string;
      timestamp: string;
      level: "info" | "success" | "warning" | "error";
      stage: string;
      message: string;
      details?: Record<string, string | number | boolean | null>;
    }>;
  };
  chat: {
    status: string;
    lastUserText: string | null;
    lastAiText: string | null;
    conclusion: string | null;
    error: string | null;
  } | null;
  updatedAt: string;
};

let latestScenarioState: CompanionScenarioState | null = null;

export function publishCompanionScenarioState(
  state: CompanionScenarioState,
): void {
  latestScenarioState = state;
  window.dispatchEvent(
    new CustomEvent<CompanionScenarioState>(COMPANION_SCENARIO_STATE_EVENT, {
      detail: state,
    }),
  );
}

export function readCompanionScenarioState(): CompanionScenarioState | null {
  return latestScenarioState;
}
