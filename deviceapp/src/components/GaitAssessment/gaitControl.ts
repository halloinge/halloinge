import type { GaitResult, GaitSettings } from "./gaitEngine";
export type GaitAction = "prepare" | "start" | "stop" | "cancel" | "marker";
export type GaitPhase =
  | "preparation"
  | "starting"
  | "ready"
  | "recording"
  | "complete"
  | "error"
  | "closed";
export type GaitState = {
  phase: GaitPhase;
  settings: GaitSettings;
  cameraActive: boolean;
  ready: boolean;
  elapsedSeconds: number;
  feedback: string;
  markerPhase: "idle" | "timing" | "done";
  result: GaitResult | null;
  updatedAt: string;
};
export const GAIT_STATE_EVENT = "avatarmediki:gait-state";
let latest: GaitState | null = null;
let handler:
  | ((action: GaitAction, settings?: GaitSettings) => Promise<void>)
  | null = null;
export function publishGaitState(state: GaitState | null) {
  latest = state;
  window.dispatchEvent(new Event(GAIT_STATE_EVENT));
}
export function readGaitState() {
  return latest;
}
export function registerGaitControls(value: NonNullable<typeof handler>) {
  handler = value;
  window.dispatchEvent(new Event("avatarmediki:gait-controls-ready"));
  return () => {
    if (handler === value) handler = null;
  };
}
export async function executeGaitAction(
  action: GaitAction,
  settings?: GaitSettings,
) {
  if (!handler) throw new Error("Die Ganganalyse ist noch nicht geöffnet.");
  await handler(action, settings);
}

export function waitForGaitControls(): Promise<void> {
  if (handler) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("avatarmediki:gait-controls-ready", ready);
    };
    const ready = () => {
      cleanup();
      resolve();
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("Die Ganganalyse konnte nicht geöffnet werden."));
    }, 3000);
    window.addEventListener("avatarmediki:gait-controls-ready", ready);
  });
}
