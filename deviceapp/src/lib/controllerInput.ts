import { nfcCards, type NfcCard, photoButtons, type PhotoButton } from "./photoButtons";

export const CONTROLLER_ACTIONS = [
  "back",
  "select",
  "next",
  "previous",
  "assistant",
  "readSelection",
  "none",
] as const;

export type DeviceControllerAction = (typeof CONTROLLER_ACTIONS)[number];

export type DeviceControllerSettings = {
  cards?: NfcCard[];
  photoButtons?: PhotoButton[];
  enabled: boolean;
  bindings: {
    topLeft: DeviceControllerAction;
    topRight: DeviceControllerAction;
    rotateClockwise: DeviceControllerAction;
    rotateCounterClockwise: DeviceControllerAction;
    knobPress: DeviceControllerAction;
  };
};

export type DeviceControllerControl = keyof DeviceControllerSettings["bindings"];

export const DEVICE_CONTROLLER_INPUT_EVENT =
  "avatarmediki:controller-input" as const;

export type DeviceControllerInputSource = "keyboard" | "gamepad" | "native";

export type DeviceControllerInputDetail = Readonly<{
  control: DeviceControllerControl;
  action: DeviceControllerAction;
  source: DeviceControllerInputSource;
  timestamp: number;
}>;

export const DEFAULT_CONTROLLER_SETTINGS: DeviceControllerSettings = {
  enabled: false,
  bindings: {
    topLeft: "assistant",
    topRight: "select",
    rotateClockwise: "next",
    rotateCounterClockwise: "previous",
    knobPress: "back",
  },
};

const ACTION_SET = new Set<string>(CONTROLLER_ACTIONS);

const CONTROL_KEYS: Record<DeviceControllerControl, readonly string[]> = {
  topLeft: ["MediaTrackPrevious", "MediaPreviousTrack", "F13"],
  topRight: ["MediaTrackNext", "MediaNextTrack", "F14"],
  rotateClockwise: ["AudioVolumeUp", "VolumeUp", "F15"],
  rotateCounterClockwise: ["AudioVolumeDown", "VolumeDown", "F16"],
  knobPress: ["AudioVolumeMute", "VolumeMute", "F17"],
};

const GAMEPAD_BUTTONS: Record<DeviceControllerControl, readonly number[]> = {
  topLeft: [1],
  topRight: [0],
  rotateClockwise: [5, 13, 15],
  rotateCounterClockwise: [4, 12, 14],
  knobPress: [10],
};

const GAMEPAD_AXIS_THRESHOLD = 0.65;

const SHORTCUT_BY_ACTION: Record<
  Exclude<DeviceControllerAction, "none">,
  { key: string; code: string }
> = {
  back: { key: "Escape", code: "Escape" },
  select: { key: "Enter", code: "Enter" },
  next: { key: "ArrowRight", code: "ArrowRight" },
  previous: { key: "ArrowLeft", code: "ArrowLeft" },
  assistant: { key: "b", code: "KeyB" },
  readSelection: { key: "F2", code: "F2" },
};

function configuredAction(
  value: unknown,
  fallback: DeviceControllerAction,
): DeviceControllerAction {
  return typeof value === "string" && ACTION_SET.has(value)
    ? (value as DeviceControllerAction)
    : fallback;
}

export function configuredControllerSettings(
  value: unknown,
): DeviceControllerSettings {
  const controller =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const bindingsValue = controller.bindings;
  const bindings =
    bindingsValue && typeof bindingsValue === "object"
      ? (bindingsValue as Record<string, unknown>)
      : {};
  const cards = nfcCards.safeParse(controller.cards);
  const buttons = photoButtons.safeParse(controller.photoButtons);
  return {
    ...(cards.success && cards.data.length ? { cards: cards.data } : {}),
    ...(buttons.success && buttons.data.length ? { photoButtons: buttons.data } : {}),
    enabled: controller.enabled === true,
    bindings: {
      topLeft: configuredAction(
        bindings.topLeft,
        DEFAULT_CONTROLLER_SETTINGS.bindings.topLeft,
      ),
      topRight: configuredAction(
        bindings.topRight,
        DEFAULT_CONTROLLER_SETTINGS.bindings.topRight,
      ),
      rotateClockwise: configuredAction(
        bindings.rotateClockwise,
        DEFAULT_CONTROLLER_SETTINGS.bindings.rotateClockwise,
      ),
      rotateCounterClockwise: configuredAction(
        bindings.rotateCounterClockwise,
        DEFAULT_CONTROLLER_SETTINGS.bindings.rotateCounterClockwise,
      ),
      knobPress: configuredAction(
        bindings.knobPress,
        DEFAULT_CONTROLLER_SETTINGS.bindings.knobPress,
      ),
    },
  };
}

export function isDeviceControllerControl(
  value: unknown,
): value is DeviceControllerControl {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(CONTROL_KEYS, value)
  );
}

function normalizedKey(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/[\s_-]/g, "").toLowerCase()
    : "";
}

export function controllerControlForKeyValues(
  code: unknown,
  key: unknown,
): DeviceControllerControl | null {
  const received = new Set([normalizedKey(code), normalizedKey(key)]);
  for (const [control, expectedKeys] of Object.entries(CONTROL_KEYS) as Array<
    [DeviceControllerControl, readonly string[]]
  >) {
    if (expectedKeys.some((expected) => received.has(normalizedKey(expected)))) {
      return control;
    }
  }
  return null;
}

function activeGamepadButton(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0.5;
  if (!value || typeof value !== "object") return false;

  const button = value as { pressed?: unknown; value?: unknown };
  return (
    button.pressed === true ||
    (typeof button.value === "number" && button.value > 0.5)
  );
}

/**
 * Maps the standard browser Gamepad layout to the five configurable input
 * groups. Button objects are accepted as unknown values so the mapping stays
 * easy to test without constructing browser-native Gamepad instances.
 */
export function controllerControlsForGamepadState(
  buttons: readonly unknown[],
  axes: readonly unknown[],
): DeviceControllerControl[] {
  const active = new Set<DeviceControllerControl>();

  for (const [control, indices] of Object.entries(GAMEPAD_BUTTONS) as Array<
    [DeviceControllerControl, readonly number[]]
  >) {
    if (indices.some((index) => activeGamepadButton(buttons[index]))) {
      active.add(control);
    }
  }

  const horizontal = typeof axes[0] === "number" ? axes[0] : 0;
  const vertical = typeof axes[1] === "number" ? axes[1] : 0;
  if (
    horizontal >= GAMEPAD_AXIS_THRESHOLD ||
    vertical >= GAMEPAD_AXIS_THRESHOLD
  ) {
    active.add("rotateClockwise");
  }
  if (
    horizontal <= -GAMEPAD_AXIS_THRESHOLD ||
    vertical <= -GAMEPAD_AXIS_THRESHOLD
  ) {
    active.add("rotateCounterClockwise");
  }

  return [...active];
}

export function shortcutForControllerAction(
  action: DeviceControllerAction,
): { key: string; code: string } | null {
  if (action === "none") return null;
  return SHORTCUT_BY_ACTION[action];
}
