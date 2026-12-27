/// <reference types="vite/client" />

declare const __APP_BUILD_ID__: string;

type AvatarMedikiRuntimeConfig = Readonly<{
  authMode: string;
  memoWssUrl: string;
  deviceId: string;
  avatarMedikiDeviceId: string;
  calendarId: string;
  webRtcIceServers: string;
  companionApiUrl: string;
  companionDeviceSocketUrl: string;
  weatherLocation: string;
}>;

type WhatsAppShellPhase =
  | "idle"
  | "loading"
  | "ready"
  | "error"
  | "unavailable";

type EmbeddedAppShellState = Readonly<{
  phase: WhatsAppShellPhase;
  message: string;
}>;

type WhatsAppShellState = EmbeddedAppShellState;

type WebContentsBounds = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
}>;

type NativeBrightnessState = Readonly<{
  available: boolean;
  percent: number | null;
  controller:
    | "linux-backlight"
    | "windows-wmi"
    | "macos-brightness"
    | "android-window"
    | "unsupported";
  message?: string;
}>;

type NativeBluetoothAudioDevice = Readonly<{
  address: string;
  name: string;
  paired: boolean;
  trusted: boolean;
  connected: boolean;
  audioCapable: boolean;
  active: boolean;
}>;

type NativeAudioOutputState = Readonly<{
  available: boolean;
  controller: "linux-bluez-pulseaudio" | "unsupported";
  selectedDeviceAddress: string | null;
  activeDeviceAddress: string | null;
  devices: readonly NativeBluetoothAudioDevice[];
  message?: string;
}>;

type NativeDeviceDiagnostics = Readonly<{
  performance?: import("./lib/devicePerformance").DevicePerformanceDiagnostics | null;
  battery: Readonly<{
    available: boolean;
    percent: number | null;
    charging: boolean | null;
  }>;
  network: Readonly<{
    online: boolean;
    type: "wifi" | "cellular" | "ethernet" | "vpn" | "unknown" | "offline";
    wifiSsid: string | null;
    wifiSignalPercent: number | null;
    estimatedDownlinkMbps: number | null;
    estimatedUplinkMbps: number | null;
    effectiveType: string | null;
    rttMs: number | null;
    simInUse: boolean | null;
    modemPresent?: boolean | null;
    mobileHardware?: import("./lib/mobileHardware").MobileHardware | null;
    cellular?: { connected: boolean; internet: boolean | null; checkedAt: string | null };
  }>;
}>;

type NativeControllerControl =
  | "topLeft"
  | "topRight"
  | "rotateClockwise"
  | "rotateCounterClockwise"
  | "knobPress";

type NativeControllerState = Readonly<{
  supported: boolean;
  enabled: boolean;
  focused: boolean;
  devicePresent: boolean;
  detection: "unknown" | "present" | "absent" | "error";
  permission: "unknown" | "not-required" | "required" | "granted";
  active: boolean;
  complete: boolean;
  registeredControls: Readonly<Record<NativeControllerControl, boolean>>;
  message: string;
}>;

type NativeControllerInput = Readonly<{
  control: NativeControllerControl;
  source: "d100h";
  timestamp: number;
}>;

type NativeWifiConnectInput = Readonly<{
  ssid: string;
  identity?: string;
  passphrase?: string;
  security?: string;
  authentication?: string;
  encryption?: string;
}>;

type NativePowerState = Readonly<{
  available: boolean;
  mode: "suspend" | "screen-off";
  screenOffAvailable: boolean;
  screenOff: boolean;
  touchWakeAvailable?: boolean;
}>;

type AvatarMedikiShell = Readonly<{
  tv?: Readonly<{ setCallActive: (active: boolean) => Promise<void> }>;
  onNavigationKey?: (listener: (key: "Escape" | "ArrowLeft" | "ArrowRight" | "Enter") => void) => () => void;
  deviceControl?: {
    subscribe: (listener: (command: { id: string; deadline: number; name: string; arguments: unknown; expectedAppId?: string }) => void) => () => void;
    reply: (id: string, result: unknown) => Promise<void>;
    publishState: (state: import("./components/DeviceVoiceAssistant/deviceStatus").DeviceStatus) => Promise<void>;
  };
  keyboard?: Readonly<{
    getPreference: () => Promise<"auto" | "web" | "system">;
    setPreference: (mode: "auto" | "web" | "system") => Promise<void>;
  }>;
  platform: string;
  power?: Readonly<{
    get: () => Promise<NativePowerState>;
    setMode: (mode: "suspend" | "screen-off") => Promise<NativePowerState>;
    setScreenOff?: (off: boolean) => Promise<NativePowerState>;
  }>;
  volume?: Readonly<{
    get: () => Promise<{ available: boolean; percent?: number; muted?: boolean }>;
    apply: (input: { action: "set" | "change" | "mute" | "unmute"; value?: number }) => Promise<{ available: boolean; percent?: number; muted?: boolean }>;
  }>;
  audioInput?: Readonly<{
    get: () => Promise<unknown>;
    setBoost: (input: { id: string; db: number }) => Promise<unknown>;
  }>;
  brightness: Readonly<{
    get: () => Promise<NativeBrightnessState>;
    set: (percent: number) => Promise<NativeBrightnessState>;
  }>;
  bluetooth?: Readonly<{
    get: () => Promise<import("./lib/bluetoothControl").BluetoothState>;
    command: (action: string, input?: unknown) => Promise<import("./lib/bluetoothControl").BluetoothState>;
    onSignal: (listener: (signal: import("./lib/bluetoothControl").PuckSignal) => void) => () => void;
  }>;
  audioOutput: Readonly<{
    get: () => Promise<NativeAudioOutputState>;
    scan: () => Promise<NativeAudioOutputState>;
    select: (target: "internal" | string) => Promise<NativeAudioOutputState>;
    disconnect: (address: string) => Promise<NativeAudioOutputState>;
  }>;
  diagnostics: Readonly<{
    get: () => Promise<NativeDeviceDiagnostics>;
  }>;
  cards?: Readonly<{
    subscribe: (listener: (uid: string | null) => void) => () => void;
  }>;
  controller: Readonly<{
    getState: () => Promise<NativeControllerState>;
    setEnabled: (enabled: boolean) => Promise<NativeControllerState>;
    requestAccessibility: () => Promise<NativeControllerState>;
    refresh: () => Promise<NativeControllerState>;
    onControl: (
      listener: (input: NativeControllerInput) => void,
    ) => () => void;
    onState: (
      listener: (state: NativeControllerState) => void,
    ) => () => void;
  }>;
  wifi?: Readonly<{
    status?: () => Promise<{ ssid?: string; wired?: boolean }>;
    mode?: () => Promise<{ mode: "wifi-preferred" | "wifi-only" | "sim-only" }>;
    setMode?: (input: { mode: "wifi-preferred" | "wifi-only" | "sim-only" }) => Promise<{ mode: "wifi-preferred" | "wifi-only" | "sim-only" }>;
    remoteConnect?: (input: NativeWifiConnectInput & { hidden?: boolean }) => Promise<unknown>;
    scan: () => Promise<unknown>;
    connect: (input: NativeWifiConnectInput) => Promise<unknown>;
  }>;
  homeAssistant?: Readonly<{
    snapshot?: () => Promise<unknown>;
    execute?: (input: { entityId: string; action: string }) => Promise<unknown>;
    getState: () => Promise<EmbeddedAppShellState>;
    hide: () => Promise<void>;
    reload: () => Promise<EmbeddedAppShellState>;
    show: (bounds: WebContentsBounds) => Promise<EmbeddedAppShellState>;
    onState: (listener: (state: EmbeddedAppShellState) => void) => () => void;
  }>;
  newsReader?: Readonly<{
    onBack: (listener: () => void) => () => void;
    show: (input: { url: string; bounds: WebContentsBounds }) => Promise<EmbeddedAppShellState>;
    hide: () => Promise<void>;
    close: () => Promise<void>;
    scroll: (direction: 1 | -1) => Promise<void>;
    onState: (listener: (state: EmbeddedAppShellState) => void) => () => void;
  }>;
  whatsapp: Readonly<{
    getState: () => Promise<WhatsAppShellState>;
    hide: () => Promise<void>;
    reload: () => Promise<WhatsAppShellState>;
    show: (bounds: WebContentsBounds) => Promise<WhatsAppShellState>;
    onState: (listener: (state: WhatsAppShellState) => void) => () => void;
  }>;
}>;

type AvatarMedikiAndroidBridge = Readonly<{
  getBrightness: () => string;
  setBrightness: (percent: number) => string;
  getDeviceDiagnostics: () => string;
}>;

interface Window {
  __AVATARMEDIKI_CONFIG__?: AvatarMedikiRuntimeConfig;
  AvatarMediKiAndroid?: AvatarMedikiAndroidBridge;
  avatarmedikiShell?: AvatarMedikiShell;
}
