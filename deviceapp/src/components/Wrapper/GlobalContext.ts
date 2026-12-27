import { createContext, useContext, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { DetectionDeveloperSettings } from "@/lib/backgroundDetection";
import type { RealtimeVoice } from "../LiveMedicationAudioChat/voiceSettings";
import type { RealtimeInputNoiseReduction } from "../LiveMedicationAudioChat/audioInputSettings";
import type { IntakeDisplayState } from "../MedicationIntake/intakePresentation";

export type GlobalInfo = {
  status?:
    | "scene"
    | "info"
    | "analyzing"
    | "reminder"
    | "success"
    | "error"
    | "question"
    | "warning"
    | "waiting"
    | string;
  title?: string;
  sound?: string;
  soundProfile?: "staged-intake";
  intakePresentation?: "home" | "overlay";
  intakeSoundWindow?: { startsAt: number; endsAt: number };
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  medicationChat?: boolean;
  dismissAfterMs?: number;
  actions?: Array<{
    label: string;
    onAction: () => void;
    kind?: "primary" | "secondary";
  }>;
  reasonText?: string;
  reasonProbability?: number;
  [key: string]: unknown;
};

export type AuthProfile = {
  name?: string;
  email?: string;
  nickname?: string;
  picture?: string;
  roles?: string[];
  [key: string]: unknown;
};

export type GlobalSettings = {
  detectionSettingsVersion?: number;
  weatherOpen?: boolean;
  fallDetectionEnabled?: boolean;
  intakeDetectionEnabled?: boolean;
  intakeWithoutAnaboxTrigger?: boolean;
  detectionDeveloperSettings?: Partial<DetectionDeveloperSettings>;
  lowPerformanceMode?: boolean;
  globalInfoSoundDisabled?: boolean;
  notificationDebugEnabled?: boolean;
  notificationDebugVariant?: string;
  smilieExpression?: string;
  vadSilenceDurationMs?: number;
  vadThreshold?: number;
  microphoneDeviceId?: string;
  audioOutputDeviceId?: string;
  microphoneEchoCancellation?: boolean;
  microphoneNoiseSuppression?: boolean;
  microphoneAutoGainControl?: boolean;
  realtimeInputNoiseReduction?: RealtimeInputNoiseReduction;
  realtimeVoice?: RealtimeVoice;
  realtimeSpeakingSpeed?: number;
  autoAcceptVideoCalls?: boolean;
};

export type VoiceChatController = {
  medicationTest?: boolean;
  purpose: "medication" | "device-assistant";
  contextHint?: string;
  autoStartSignal: number;
  startRequestSignal: number;
  stopRequestSignal: number;
  onConclusion?: (conclusionText: string) => void;
  onSessionStateChange?: (state: string) => void;
  isRecording: boolean;
  isConnecting: boolean;
  isWaiting: boolean;
  isSpeaking: boolean;
  inputLevel?: number;
  isPlayingAudio?: boolean;
  isAssistantTurnActive: boolean;
  listenAfterAssistantOnly: boolean;
  conversationHistory: VoiceChatMessage[];
  lastUserText: string | null;
  lastAiText: string | null;
  conclusion: string | null;
  error: string | null;
  endedReason?: "inactivity" | null;
};

export type VoiceChatMessage = {
  role: "user" | "assistant";
  text: string;
};

export type Device = {
  id?: string;
  deviceId?: string;
  kind?: string;
  meta?: { name?: string };
  patientData?: { meta?: { firstName?: string; lastName?: string } };
  [key: string]: unknown;
};

export type CalendarEntry = {
  id?: string;
  date?: string;
  timeCategory?: string;
  intake?: { time?: string; status?: string } | null;
  intakeStatus?: string;
  status?: string;
  amount?: number;
  unit?: string;
  instruction?: string;
  emptyStomach?: boolean;
  bake?: boolean;
  localMedicationData?: {
    name?: string;
    title?: string;
    meta?: {
      name?: string;
      medicationName?: string;
      color?: string;
      dosageForm?: string;
      dosageFormText?: string;
    };
  } | null;
  medicationData?: {
    name?: string;
    title?: string;
    productName?: string;
    PRODUKTNAME?: string;
    meta?: {
      name?: string;
      medicationName?: string;
      color?: string;
      dosageForm?: string;
      dosageFormText?: string;
    };
  } | null;
  meta?: {
    name?: string;
    medicationName?: string;
    color?: string;
    medicationColor?: string;
    dosageForm?: string;
    dosageFormText?: string;
    instruction?: string;
    unit?: string;
  };
};

interface GlobalContextType {
  globalInfo?: GlobalInfo;
  setGlobalInfo: Dispatch<SetStateAction<GlobalInfo | undefined>>;
  globalSettings?: GlobalSettings;
  setGlobalSettings: Dispatch<SetStateAction<GlobalSettings | undefined>>;
  settingsImageAnalysisContent?: ReactNode;
  setSettingsImageAnalysisContent: Dispatch<
    SetStateAction<ReactNode | undefined>
  >;
  settingsCameraContent?: ReactNode;
  setSettingsCameraContent: Dispatch<SetStateAction<ReactNode | undefined>>;
  cameraActive: boolean;
  setCameraActive: Dispatch<SetStateAction<boolean>>;
  voiceChatController: VoiceChatController;
  setVoiceChatController: Dispatch<SetStateAction<VoiceChatController>>;
  settingsDeepAiResult?: any | null;
  setSettingsDeepAiResult: Dispatch<SetStateAction<any | null | undefined>>;
  intakeTimes?: number[];
  setIntakeTimes: Dispatch<SetStateAction<number[] | undefined>>;
  setActiveIntakeTime: (time: number | null) => void;
  activeIntakeTime: number | null;
  intakeDisplay: IntakeDisplayState | null;
  setIntakeDisplay: Dispatch<SetStateAction<IntakeDisplayState | null>>;
  patientId: string;
  profile: AuthProfile | null;
  displayName: string;
  roles: string[];
  devices: Device[];
  lastIntakeIso: string | null;
  calendarEntries: CalendarEntry[];
  todayEntries: CalendarEntry[];
  patientNameFromDevice: string | null;
  anaboxSmartDevice: Device | undefined;
  anaboxSmartLastIntake: string | null;
}

export const GlobalContext = createContext<GlobalContextType | undefined>(
  undefined,
);

export function useGlobal() {
  const context = useContext(GlobalContext);
  if (!context) throw new Error("useGlobal must be used within a GlobalProvider");
  return context;
}
