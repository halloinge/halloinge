export const CARD_ACTIVATION_MODES = [
  "direct",
  "selectThenOpen",
  "doubleTap",
] as const;

export type CardActivationMode = (typeof CARD_ACTIVATION_MODES)[number];

export type DeviceUiSettings = {
  addressMode?: "formal" | "informal";
  cardActivation: CardActivationMode;
  reduceMotion: boolean;
  swipeGestures: boolean;
  buttonSounds: boolean;
  textSize?: "standard" | "large";
  dataSaver?: boolean;
  announceSelection?: boolean;
  powerButtonMode?: "suspend" | "screen-off";
};

export const DEFAULT_DEVICE_UI_SETTINGS: DeviceUiSettings = {
  addressMode: "formal",
  cardActivation: "direct",
  reduceMotion: false,
  swipeGestures: true,
  buttonSounds: true,
};

const CARD_ACTIVATION_MODE_SET = new Set<string>(CARD_ACTIVATION_MODES);

export function configuredDeviceUiSettings(value: unknown): DeviceUiSettings {
  const settings =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const cardActivation = settings.cardActivation;

  return {
    addressMode: settings.addressMode === "informal" ? "informal" : "formal",
    cardActivation:
      typeof cardActivation === "string" &&
      CARD_ACTIVATION_MODE_SET.has(cardActivation)
        ? (cardActivation as CardActivationMode)
        : DEFAULT_DEVICE_UI_SETTINGS.cardActivation,
    reduceMotion: settings.reduceMotion === true,
    swipeGestures: settings.swipeGestures !== false,
    buttonSounds: settings.buttonSounds !== false,
    ...(settings.textSize === "large" || settings.textSize === "standard"
      ? { textSize: settings.textSize }
      : {}),
    ...(settings.dataSaver === true ? { dataSaver: true } : {}),
    ...(typeof settings.announceSelection === "boolean"
      ? { announceSelection: settings.announceSelection }
      : {}),
    ...(settings.powerButtonMode === "suspend" || settings.powerButtonMode === "screen-off"
      ? { powerButtonMode: settings.powerButtonMode }
      : {}),
  };
}
