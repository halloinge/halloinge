import { useDeviceAddressMode } from "@/components/DeviceAddress/context";
import { addressInstructions } from "@/lib/deviceAddress";
import { audioLevel, applyAudioOutput } from "@/lib/audioDevices";
import { INTAKE_SUMMARY_INSTRUCTION } from "../MedicationIntake/intakeFeedback";
import { buildMedicationInstructions } from "./medicationInstructions";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  readStoredBasePrompt,
  subscribeToStoredBasePrompt,
} from "./promptStorage";
import { normalizeRealtimeVoice } from "./voiceSettings";
import { createConversationInactivityMonitor } from "./conversationInactivity";
import {
  createVoiceChatAudioConstraints,
  normalizeMicrophoneAutoGainControl,
  normalizeMicrophoneDeviceId,
  normalizeMicrophoneEchoCancellation,
  normalizeMicrophoneNoiseSuppression,
  normalizeRealtimeInputNoiseReduction,
  normalizeVadThreshold,
} from "./audioInputSettings";
import {
  useGlobal,
  type VoiceChatMessage as ConversationMessage,
} from "../Wrapper/GlobalProvider";
import { normalizeVadSilenceDurationMs } from "./vadSettings";
import { useDeviceControl } from "../DeviceControl";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { getDeviceCredential, pairedDeviceHeaders } from "@/lib/devicePairing";
import { getVoiceChatPlaybackGain } from "./playbackGain";
import {
  buildRealtimeTranscriptionPrompt,
  configuredVoiceAssistantRealtimeModel,
  configuredVoiceAssistantTranscriptionModel,
} from "@/lib/voiceAssistantSettings";

type LogPayload = {
  type: string;
  meta: Record<string, unknown>;
};

export type RealtimeFunctionTool = {
  type: "function";
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type DeviceAssistantToolCall = {
  name: string;
  arguments: unknown;
};

export type DeviceAssistantToolResult = {
  output: unknown;
  endSession?: boolean;
};

type LiveMedicationAudioChatProps = {
  deviceAssistantInstructions?: string;
  deviceAssistantTools?: readonly RealtimeFunctionTool[];
  realtimeModel?: unknown;
  transcriptionModel?: unknown;
  transcriptionHints?: unknown;
  transcriptionTerms?: readonly unknown[];
  /** Optional owned audio stream used while the assistant controls an active call. */
  deviceAssistantInputStream?: MediaStream | null;
  onDeviceAssistantToolCall?: (
    call: DeviceAssistantToolCall,
  ) => Promise<DeviceAssistantToolResult>;
};

const EMPTY_REALTIME_FUNCTION_TOOLS: readonly RealtimeFunctionTool[] = [];
const EMPTY_TRANSCRIPTION_TERMS: readonly unknown[] = [];

function normalizeRealtimeSpeakingSpeed(value: unknown) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0.25 &&
    value <= 1.5
    ? value
    : 1;
}

const CONSISTENT_SPEECH_INSTRUCTIONS = `# Persönlichkeit und Ton
Verwende durchgängig die konfigurierte Anrede.
- Sprich auf muttersprachlichem Niveau in natürlichem Deutsch mit einer authentischen sachsen-anhaltischen Färbung.
- Verwende eine natürliche regionale Satzmelodie, Betonung und einen sachsen-anhaltischen Sprechrhythmus. Vermeide englische oder amerikanische Intonation und Vokalfärbung.
- Lass den Dialekt dezent und ungezwungen einfließen. Sprich gut verständlich und niemals übertrieben, aufgesetzt oder karikierend.
- Formuliere idiomatisch auf Deutsch und vermeide wörtlich aus dem Englischen übertragene Wendungen sowie unnötige Anglizismen.
- Bleibe während der gesamten Sitzung bei derselben ruhigen, warmen und sachlichen Betreuungsstimme.
- Halte Tonhöhe, Sprechtempo, Lautstärke und emotionale Intensität über alle Antworten hinweg möglichst konstant.
- Spiegle nicht die emotionale Intensität oder Sprechweise des Nutzers.
- Wechsle weder Rolle noch Persönlichkeit.

# Antwortlänge
- Antworte normalerweise mit nur einem sehr kurzen Satz und höchstens 12 Wörtern.
- Komm direkt zum Punkt. Vermeide Erklärungen, Wiederholungen, Einleitungen und Zusammenfassungen.
- Stelle bei Bedarf nur eine kurze Rückfrage.
- Werde nur ausführlicher, wenn der Nutzer ausdrücklich darum bittet oder wichtige Sicherheitsinformationen es erfordern.`;

type CompletedRealtimeFunctionCall = {
  name: string;
  callId: string;
  arguments: unknown;
};

function completedFunctionCalls(
  message: Record<string, any>,
): CompletedRealtimeFunctionCall[] {
  if (message.type !== "response.done") return [];

  const output = message.response?.output;
  if (!Array.isArray(output)) return [];

  return output.flatMap((item: Record<string, unknown>) => {
    if (
      item?.type !== "function_call" ||
      typeof item.name !== "string" ||
      typeof item.call_id !== "string"
    ) {
      return [];
    }

    return [
      {
        name: item.name,
        callId: item.call_id,
        arguments: item.arguments,
      },
    ];
  });
}

function arrayBufferToBase64(buffer: ArrayBufferLike): string {
  const bytes = new Uint8Array(buffer as ArrayBuffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16FromFloat32(float32: Float32Array): Int16Array {
  const out = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function resampleLinear(
  input: Float32Array,
  sourceRate: number,
  targetRate: number,
): Float32Array {
  if (sourceRate === targetRate) return input;
  const ratio = sourceRate / targetRate;
  const outputLength = Math.round(input.length / ratio);
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const index = Math.floor(pos);
    const frac = pos - index;
    const s0 = input[index] ?? 0;
    const s1 = input[index + 1] ?? s0;
    output[i] = s0 + (s1 - s0) * frac;
  }
  return output;
}

export default function LiveMedicationAudioChat({
  deviceAssistantInstructions,
  deviceAssistantTools = EMPTY_REALTIME_FUNCTION_TOOLS,
  realtimeModel: configuredRealtimeModel,
  transcriptionModel: configuredTranscriptionModel,
  transcriptionHints,
  transcriptionTerms = EMPTY_TRANSCRIPTION_TERMS,
  deviceAssistantInputStream = null,
  onDeviceAssistantToolCall,
}: LiveMedicationAudioChatProps = {}) {
  const { playbackVolumePercent: effectiveVolumePercent } = useDeviceControl();
  const {
    todayEntries,
    anaboxSmartDevice,
    voiceChatController,
    setVoiceChatController,
    globalSettings,
  } = useGlobal();
  const aiLogDeviceId = getDeviceCredential()?.deviceId || runtimeConfig.avatarMedikiDeviceId;
  const {
    purpose,
    contextHint,
    autoStartSignal,
    startRequestSignal,
    stopRequestSignal,
    onConclusion,
    onSessionStateChange,
    isRecording,
    isConnecting,
    listenAfterAssistantOnly,
    conversationHistory,
  } = voiceChatController;

  const patchVoiceChatController = (
    patch: Partial<typeof voiceChatController>,
  ) => {
    setVoiceChatController((current) => ({ ...current, ...patch }));
  };

  const conversationHistoryRef = useRef<ConversationMessage[]>([]);
  const deviceAssistantToolCallRef = useRef(onDeviceAssistantToolCall);
  const deviceAssistantInputStreamRef = useRef(deviceAssistantInputStream);
  const lastAutoStartSignalRef = useRef(0);
  const lastStartRequestSignalRef = useRef(0);
  const lastStopRequestSignalRef = useRef(0);

  const sendLog = (log: LogPayload) => {
    if (voiceChatController.medicationTest) return;
    if (!aiLogDeviceId) {
      return;
    }

    const calendarEntries = todayEntries
      .map((e) => e.id)
      .filter((id): id is string => Boolean(id));
    fetch(`/api/ai/log/${aiLogDeviceId}`, {
      method: "POST",
      headers: pairedDeviceHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        ...log,
        calendarEntries,
        patient: anaboxSmartDevice?.patient,
        organization: anaboxSmartDevice?.organization,
      }),
    }).catch(console.error);
  };

  const addressMode = useDeviceAddressMode();
  const [basePrompt, setBasePrompt] = useState(readStoredBasePrompt);

  // keep ref in sync so handlers always see current history
  useEffect(() => {
    conversationHistoryRef.current = conversationHistory;
  }, [conversationHistory]);

  useEffect(() => {
    deviceAssistantToolCallRef.current = onDeviceAssistantToolCall;
  }, [onDeviceAssistantToolCall]);

  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silenceGainRef = useRef<GainNode | null>(null);

  const playbackContextRef = useRef<AudioContext | null>(null);
  const playbackGainRef = useRef<GainNode | null>(null);
  const playbackGainValueRef = useRef(0);
  const playbackTimeRef = useRef<number>(0);
  const playbackSegmentsRef = useRef<
    Array<{
      itemId: string | null;
      source: AudioBufferSourceNode;
      startTime: number;
      endTime: number;
      durationMs: number;
      accounted: boolean;
    }>
  >([]);

  const lastMeterUpdateRef = useRef(0);
  const inputSampleRateRef = useRef<number>(48000);
  const targetSampleRate = 24000;
  const vadSilenceDurationMs = normalizeVadSilenceDurationMs(
    globalSettings?.vadSilenceDurationMs,
  );
  const vadThreshold = normalizeVadThreshold(globalSettings?.vadThreshold);
  const microphoneDeviceId = normalizeMicrophoneDeviceId(
    globalSettings?.microphoneDeviceId,
  );
  const microphoneEchoCancellation = normalizeMicrophoneEchoCancellation(
    globalSettings?.microphoneEchoCancellation,
  );
  const microphoneNoiseSuppression = normalizeMicrophoneNoiseSuppression(
    globalSettings?.microphoneNoiseSuppression,
  );
  const microphoneAutoGainControl = normalizeMicrophoneAutoGainControl(
    globalSettings?.microphoneAutoGainControl,
  );
  const realtimeInputNoiseReduction =
    normalizeRealtimeInputNoiseReduction(
      globalSettings?.realtimeInputNoiseReduction,
    );
  const realtimeVoice = normalizeRealtimeVoice(globalSettings?.realtimeVoice);
  const realtimeSpeakingSpeed = normalizeRealtimeSpeakingSpeed(
    globalSettings?.realtimeSpeakingSpeed,
  );
  const realtimeModel = configuredVoiceAssistantRealtimeModel(
    configuredRealtimeModel,
  );
  const transcriptionModel = configuredVoiceAssistantTranscriptionModel(
    configuredTranscriptionModel,
  );
  const transcriptionPrompt = useMemo(
    () =>
      buildRealtimeTranscriptionPrompt({
        purpose,
        contextualTerms: transcriptionTerms,
        customHints: transcriptionHints,
      }),
    [purpose, transcriptionHints, transcriptionTerms],
  );
  const playbackGain = getVoiceChatPlaybackGain(
    effectiveVolumePercent,
    purpose === "medication" && Boolean(contextHint),
  );
  playbackGainValueRef.current = playbackGain;

  const turnInFlightRef = useRef(false);
  const didKickoffRef = useRef(false);
  const currentAiTextRef = useRef<string>("");
  const partialUserTextRef = useRef({ itemId: "", text: "" });
  const hiddenAiTextRef = useRef<string>("");
  const logSentRef = useRef(false);
  const activeResponseIdRef = useRef<string | null>(null);
  const assistantOutputItemIdRef = useRef<string | null>(null);
  const assistantPlayedAudioMsRef = useRef(0);
  const assistantResponsePendingRef = useRef(false);
  const assistantTurnActiveRef = useRef(false);
  const listenAfterAssistantOnlyRef = useRef(true);
  const conclusionNotifiedRef = useRef(false);
  const sessionStartedRef = useRef(false);
  const isCaptureActiveRef = useRef(false);
  const suppressAssistantAudioRef = useRef(false);
  const pendingConclusionRef = useRef<string | null>(null);
  const activeResponseModeRef = useRef<"spoken" | "summary_check">("spoken");
  const handledFunctionCallIdsRef = useRef<Set<string>>(new Set());
  const sessionEpochRef = useRef(0);
  const sessionActiveRef = useRef(false);
  const inactivityRef = useRef<ReturnType<typeof createConversationInactivityMonitor> | null>(null);
  const toolCallInFlightRef = useRef(false);
  const intentionalSocketClosuresRef = useRef(new WeakSet<WebSocket>());

  const systemMessage = useMemo(() => {
    const instructions =
      purpose === "device-assistant"
        ? deviceAssistantInstructions ||
          "Du bist die deutschsprachige Sprachassistenz dieses Geräts. Antworte kurz und hilfreich."
        : buildMedicationInstructions(basePrompt, contextHint, addressMode);

    return `${instructions}\n\n${CONSISTENT_SPEECH_INSTRUCTIONS}\n\n${addressInstructions(addressMode)}`;
  }, [basePrompt, contextHint, deviceAssistantInstructions, purpose, addressMode]);

  useEffect(() => {
    return () => {
      cleanupAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onInteraction = (event: Event) => {
      if (!event.isTrusted || (event instanceof KeyboardEvent && event.repeat)) return;
      if (event.type === "pointerdown" &&
        !(event.target instanceof Element && event.target.closest(
          "button, a, input, textarea, select, [role='button'], [tabindex]",
        ))) return;
      inactivityRef.current?.activity();
    };
    window.addEventListener("pointerdown", onInteraction, true);
    window.addEventListener("keydown", onInteraction, true);
    return () => {
      window.removeEventListener("pointerdown", onInteraction, true);
      window.removeEventListener("keydown", onInteraction, true);
    };
  }, []);

  useEffect(() => {
    const storedPrompt = readStoredBasePrompt();
    setBasePrompt(storedPrompt);

    return subscribeToStoredBasePrompt((nextPrompt) => {
      setBasePrompt(nextPrompt);
    });
  }, []);

  useEffect(() => {
    listenAfterAssistantOnlyRef.current = listenAfterAssistantOnly;

    if (
      listenAfterAssistantOnly &&
      assistantTurnActiveRef.current &&
      socketRef.current?.readyState === WebSocket.OPEN
    ) {
      sendEvent({ type: "input_audio_buffer.clear" });
    }
  }, [listenAfterAssistantOnly]);

  useEffect(() => {
    if (!autoStartSignal || lastAutoStartSignalRef.current === autoStartSignal) return;
    if (isRecording || isConnecting) return;
    lastAutoStartSignalRef.current = autoStartSignal;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartSignal, isRecording, isConnecting]);

  useEffect(() => {
    if (!startRequestSignal) return;
    if (lastStartRequestSignalRef.current === startRequestSignal) return;
    if (isRecording || isConnecting) return;

    lastStartRequestSignalRef.current = startRequestSignal;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startRequestSignal, isRecording, isConnecting]);

  useEffect(() => {
    if (!stopRequestSignal) return;
    if (lastStopRequestSignalRef.current === stopRequestSignal) return;

    lastStopRequestSignalRef.current = stopRequestSignal;
    lastAutoStartSignalRef.current = autoStartSignal;
    stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopRequestSignal]);

  useEffect(() => {
    if (!playbackGainRef.current) return;
    playbackGainRef.current.gain.value = playbackGain;
  }, [playbackGain]);

  useEffect(() => {
    deviceAssistantInputStreamRef.current = deviceAssistantInputStream;
  }, [deviceAssistantInputStream]);

  useEffect(() => {
    if (socketRef.current?.readyState !== WebSocket.OPEN) return;
    initSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    deviceAssistantTools,
    listenAfterAssistantOnly,
    purpose,
    realtimeInputNoiseReduction,
    systemMessage,
    transcriptionModel,
    transcriptionPrompt,
    vadSilenceDurationMs,
    vadThreshold,
  ]);

  const sendEvent = (evt: Record<string, unknown>) => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(evt));
  };

  const sanitizeConclusionText = (text: string | null) => {
    if (!text) return null;

    const normalized = text.replace(/\s+/g, " ").trim();
    const doneIndex = normalized.lastIndexOf("DONE:");
    const withoutDone =
      doneIndex >= 0 ? normalized.slice(doneIndex + 5).trim() : normalized;

    if (!withoutDone) return null;

    const duplicateIndex = withoutDone.indexOf(".DONE:");
    if (duplicateIndex >= 0) {
      return withoutDone.slice(0, duplicateIndex + 1).trim();
    }

    return withoutDone;
  };

  const parseSummaryCheckResponse = (text: string | null) => {
    if (!text) {
      return { shouldConclude: false, conclusionText: null as string | null };
    }

    const normalized = text.replace(/\s+/g, " ").trim();
    if (!normalized) {
      return { shouldConclude: false, conclusionText: null as string | null };
    }

    if (normalized.startsWith("DONE:")) {
      return {
        shouldConclude: true,
        conclusionText: sanitizeConclusionText(normalized),
      };
    }

    return { shouldConclude: false, conclusionText: null as string | null };
  };

  const finalizeConclusionIfReady = () => {
    const conclusionText = sanitizeConclusionText(pendingConclusionRef.current);
    if (!conclusionText) return;
    if (assistantResponsePendingRef.current) return;
    if (playbackSegmentsRef.current.length > 0) return;

    patchVoiceChatController({ conclusion: conclusionText });

    if (!conclusionNotifiedRef.current) {
      conclusionNotifiedRef.current = true;
      onConclusion?.(conclusionText);
    }

    if (purpose === "medication" && !logSentRef.current) {
      logSentRef.current = true;
      sendLog({
        type: "chat",
        meta: {
          messages: conversationHistoryRef.current,
          conclusion: conclusionText,
        },
      });
    }

    pendingConclusionRef.current = null;

    const epoch = sessionEpochRef.current;
    window.setTimeout(() => {
      if (epoch === sessionEpochRef.current) stopSession();
    }, 400);
  };

  const resetAssistantResponseState = (options?: {
    clearDisplayedText?: boolean;
  }) => {
    const clearDisplayedText = options?.clearDisplayedText ?? true;
    turnInFlightRef.current = false;
    activeResponseIdRef.current = null;
    assistantResponsePendingRef.current = false;
    suppressAssistantAudioRef.current = false;
    currentAiTextRef.current = "";
    hiddenAiTextRef.current = "";
    activeResponseModeRef.current = "spoken";
    patchVoiceChatController({ isWaiting: false });
    if (clearDisplayedText) {
      patchVoiceChatController({ lastAiText: null });
    }
    syncAssistantTurnActivity();
  };

  const stopCaptureGraph = async () => {
    // Detach ownership synchronously, before awaiting close: a new session may
    // acquire its own graph while the old AudioContext is still shutting down.
    const processor = processorRef.current;
    const source = sourceNodeRef.current;
    const gain = silenceGainRef.current;
    const context = audioContextRef.current;
    const stream = streamRef.current;
    processorRef.current = null;
    sourceNodeRef.current = null;
    silenceGainRef.current = null;
    audioContextRef.current = null;
    streamRef.current = null;
    isCaptureActiveRef.current = false;
    if (processor) processor.onaudioprocess = null;
    try {
      processor?.disconnect();
      source?.disconnect();
      gain?.disconnect();
    } catch {
      // ignore
    }
    try {
      stream?.getTracks().forEach((track) => track.stop());
    } catch {
      // ignore
    }
    patchVoiceChatController({ isSpeaking: false, inputLevel: 0 });
    try {
      await context?.close();
    } catch {
      // ignore
    }
  };

  const ensureCaptureGraph = async (sessionEpoch = sessionEpochRef.current) => {
    if (!sessionActiveRef.current || sessionEpoch !== sessionEpochRef.current) {
      return false;
    }
    if (isCaptureActiveRef.current) return true;

    const suppliedStream =
      purpose === "device-assistant"
        ? deviceAssistantInputStreamRef.current
        : null;
    const hasLiveSuppliedAudio = suppliedStream
      ?.getAudioTracks()
      .some((track) => track.readyState === "live");
    let stream = hasLiveSuppliedAudio ? suppliedStream : null;
    if (!stream) {
      const audioConstraintSettings = {
        microphoneDeviceId,
        microphoneEchoCancellation,
        microphoneNoiseSuppression,
        microphoneAutoGainControl,
      };
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: createVoiceChatAudioConstraints(audioConstraintSettings),
          video: false,
        });
      } catch (error) {
        const errorName =
          typeof error === "object" && error && "name" in error
            ? String(error.name)
            : "";
        const selectedMicrophoneUnavailable =
          microphoneDeviceId &&
          (errorName === "NotFoundError" ||
            errorName === "OverconstrainedError");
        if (!selectedMicrophoneUnavailable) throw error;

        console.warn(
          "Selected microphone is unavailable; falling back to the system default.",
        );
        stream = await navigator.mediaDevices.getUserMedia({
          audio: createVoiceChatAudioConstraints(
            audioConstraintSettings,
            false,
          ),
          video: false,
        });
      }
    }
    if (!stream) {
      throw new Error("Kein Mikrofonstream verfügbar.");
    }
    if (!sessionActiveRef.current || sessionEpoch !== sessionEpochRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return false;
    }
    streamRef.current = stream;

    const audioCtx = new AudioContext();
    audioContextRef.current = audioCtx;
    inputSampleRateRef.current = audioCtx.sampleRate;

    if (audioCtx.state === "suspended") {
      try {
        await audioCtx.resume();
      } catch {
        // ignore
      }
    }

    if (!sessionActiveRef.current || sessionEpoch !== sessionEpochRef.current) {
      if (audioContextRef.current === audioCtx) audioContextRef.current = null;
      if (streamRef.current === stream) streamRef.current = null;
      stream.getTracks().forEach((track) => track.stop());
      try {
        await audioCtx.close();
      } catch {
        // ignore
      }
      return false;
    }

    const sourceNode = audioCtx.createMediaStreamSource(stream);
    sourceNodeRef.current = sourceNode;

    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    processorRef.current = processor;

    const silenceGain = audioCtx.createGain();
    silenceGain.gain.value = 0;
    silenceGainRef.current = silenceGain;

    processor.onaudioprocess = (e) => {
      const wsNow = socketRef.current;
      if (!wsNow || wsNow.readyState !== WebSocket.OPEN) return;
      if (
        listenAfterAssistantOnlyRef.current &&
        assistantTurnActiveRef.current
      ) {
        return;
      }

      const input = e.inputBuffer.getChannelData(0);
      if (performance.now() - lastMeterUpdateRef.current >= 100) {
        lastMeterUpdateRef.current = performance.now();
        patchVoiceChatController({ inputLevel: audioLevel(input) });
      }
      const resampled = resampleLinear(
        input,
        inputSampleRateRef.current,
        targetSampleRate,
      );
      const pcm16 = pcm16FromFloat32(resampled);
      const b64 = arrayBufferToBase64(pcm16.buffer);
      sendEvent({ type: "input_audio_buffer.append", audio: b64 });
    };

    sourceNode.connect(processor);
    processor.connect(silenceGain);
    silenceGain.connect(audioCtx.destination);
    isCaptureActiveRef.current = true;
    return true;
  };

  const resetSessionState = () => {
    turnInFlightRef.current = false;
    didKickoffRef.current = false;
    activeResponseIdRef.current = null;
    assistantOutputItemIdRef.current = null;
    assistantPlayedAudioMsRef.current = 0;
    assistantResponsePendingRef.current = false;
    assistantTurnActiveRef.current = false;
    conclusionNotifiedRef.current = false;
    isCaptureActiveRef.current = false;
    suppressAssistantAudioRef.current = false;
    currentAiTextRef.current = "";
    hiddenAiTextRef.current = "";
    pendingConclusionRef.current = null;
    activeResponseModeRef.current = "spoken";
    handledFunctionCallIdsRef.current.clear();
    toolCallInFlightRef.current = false;
    patchVoiceChatController({
      isRecording: false,
      isConnecting: false,
      isWaiting: false,
      isSpeaking: false,
      inputLevel: 0,
      isPlayingAudio: false,
      isAssistantTurnActive: false,
      lastAiText: null,
    });
  };

  const syncAssistantTurnActivity = () => {
    const nextActive =
      toolCallInFlightRef.current ||
      assistantResponsePendingRef.current ||
      playbackSegmentsRef.current.length > 0;

    inactivityRef.current?.setAssistantBusy(nextActive);

    patchVoiceChatController({
      isPlayingAudio: playbackSegmentsRef.current.length > 0,
      ...(nextActive && listenAfterAssistantOnlyRef.current ? { inputLevel: 0 } : {}),
    });
    if (assistantTurnActiveRef.current === nextActive) return;

    assistantTurnActiveRef.current = nextActive;
    patchVoiceChatController({ isAssistantTurnActive: nextActive });

    if (nextActive && listenAfterAssistantOnlyRef.current) {
      sendEvent({ type: "input_audio_buffer.clear" });
    }
  };

  const ensureSocket = async (sessionEpoch: number) => {
    const existing = socketRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) {
      return sessionActiveRef.current && sessionEpoch === sessionEpochRef.current
        ? existing
        : null;
    }

    const ticketResponse = await fetch("/api/ai/realtime-session", {
      method: "POST",
      headers: pairedDeviceHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ model: realtimeModel }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!ticketResponse.ok) {
      const body = (await ticketResponse.json().catch(() => ({}))) as {
        message?: unknown;
        error?: unknown;
      };
      const message =
        typeof body.message === "string"
          ? body.message
          : typeof body.error === "string"
            ? body.error
            : "Das KI-Budget konnte nicht geprüft werden.";
      throw new Error(message);
    }
    const ticketBody = (await ticketResponse.json()) as { ticket?: unknown };
    if (typeof ticketBody.ticket !== "string") {
      throw new Error("Die Sprachsitzung konnte nicht autorisiert werden.");
    }
    if (!sessionActiveRef.current || sessionEpoch !== sessionEpochRef.current) return null;
    const wsProtocol = window.location.protocol === "https:" ? "wss" : "ws";
    const wsUrl = `${wsProtocol}://${window.location.host}/realtime?ticket=${encodeURIComponent(
      ticketBody.ticket,
    )}`;
    const ws = new WebSocket(wsUrl);
    socketRef.current = ws;
    let opened = false;
    let rejectOpening: ((reason?: unknown) => void) | null = null;

    ws.onmessage = (event) => {
      if (sessionActiveRef.current && sessionEpoch === sessionEpochRef.current) {
        void handleRealtimeMessage(event);
      }
    };
    ws.onerror = () => {
      if (sessionEpoch !== sessionEpochRef.current) return;
      patchVoiceChatController({
        error: "Realtime-Verbindung fehlgeschlagen.",
      });
      rejectOpening?.(new Error("ws error"));
    };
    ws.onclose = () => {
      const intentional = intentionalSocketClosuresRef.current.has(ws);
      if (!opened) rejectOpening?.(new Error("ws closed"));
      if (sessionEpoch !== sessionEpochRef.current) return;
      if (socketRef.current === ws) socketRef.current = null;
      if (!intentional) {
        stopSession();
        patchVoiceChatController({ error: "Die Sprachverbindung wurde unterbrochen." });
      }
    };

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error("ws timeout"));
      }, 15_000);
      rejectOpening = (reason) => {
        window.clearTimeout(timeout);
        reject(reason);
      };
      ws.onopen = () => {
        window.clearTimeout(timeout);
        opened = true;
        rejectOpening = null;
        resolve();
      };
    });

    if (!sessionActiveRef.current || sessionEpoch !== sessionEpochRef.current) {
      intentionalSocketClosuresRef.current.add(ws);
      if (socketRef.current === ws) socketRef.current = null;
      ws.close();
      return null;
    }

    initSession();
    requestInitialAssistantQuestion();
    return ws;
  };

  const initSession = () => {
    sendEvent({
      type: "session.update",
      session: {
        type: "realtime",
        instructions: systemMessage,
        tools:
          purpose === "device-assistant"
            ? deviceAssistantTools
            : [],
        tool_choice: purpose === "device-assistant" ? "auto" : "none",
        output_modalities: ["audio"],
        audio: {
          input: {
            format: {
              type: "audio/pcm",
              rate: targetSampleRate,
            },
            noise_reduction:
              realtimeInputNoiseReduction === "off"
                ? null
                : { type: realtimeInputNoiseReduction },
            transcription: {
              model: transcriptionModel,
              language: "de",
              prompt: transcriptionPrompt,
            },
            turn_detection: {
              type: "server_vad",
              create_response: true,
              interrupt_response: !listenAfterAssistantOnly,
              prefix_padding_ms: 300,
              silence_duration_ms: vadSilenceDurationMs,
              threshold: vadThreshold,
            },
          },
          output: {
            format: {
              type: "audio/pcm",
              rate: targetSampleRate,
            },
            voice: realtimeVoice,
            speed: realtimeSpeakingSpeed,
          },
        },
      },
    });
  };

  const requestInitialAssistantQuestion = () => {
    // Der Geräteassistent startet still und wartet auf den ersten Sprachbefehl.
    if (purpose === "device-assistant") return;
    if (turnInFlightRef.current || didKickoffRef.current) return;
    didKickoffRef.current = true;
    turnInFlightRef.current = true;
    assistantResponsePendingRef.current = true;
    activeResponseModeRef.current = "spoken";
    syncAssistantTurnActivity();
    patchVoiceChatController({ isWaiting: true });
    patchVoiceChatController({ lastAiText: null });
    sendEvent({ type: "response.create" });
  };

  const requestSummaryCheck = () => {
    if (turnInFlightRef.current || pendingConclusionRef.current) return;

    turnInFlightRef.current = true;
    assistantResponsePendingRef.current = true;
    activeResponseModeRef.current = "summary_check";
    hiddenAiTextRef.current = "";
    syncAssistantTurnActivity();
    patchVoiceChatController({ isWaiting: true });
    sendEvent({
      type: "response.create",
      response: {
        output_modalities: ["text"],
        instructions: `Pruefe nur intern, ob das Gespraech bereits abgeschlossen wurde.

Wenn die letzte Assistenzaussage eine Verabschiedung ohne weitere Rueckfrage ist und genug Kontext fuer den wahrscheinlichsten Grund vorliegt, antworte exakt so:
DONE: <sehr kurze Zusammenfassung des wahrscheinlichsten Grundes>
KATEGORIE: [1--6]\
SICHERHEIT: hoch / mittel / niedrig

Wenn der Nutzer laut Gespraech bereits eingenommen hat UND die letzte Assistenzaussage eine Verabschiedung ohne weitere Rueckfrage ist, antworte ebenfalls. Eine noch offene Frage zum Einnahmezeitpunkt oder zum Grund einer bestaetigten spaeteren Einnahme erfordert CONTINUE:
DONE: <sehr kurze Zusammenfassung>
KATEGORIE: [1--6]\
SICHERHEIT: hoch / mittel / niedrig

Wenn das Gespraech noch weitergehen sollte, antworte exakt:
CONTINUE${purpose === "medication" ? INTAKE_SUMMARY_INSTRUCTION : ""}`,
      },
    });
  };

  const ensurePlaybackContext = () => {
    if (playbackContextRef.current) return playbackContextRef.current;
    const ctx = new AudioContext({ sampleRate: targetSampleRate });
    const gainNode = ctx.createGain();
    gainNode.gain.value = playbackGainValueRef.current;
    gainNode.connect(ctx.destination);
    playbackContextRef.current = ctx;
    playbackGainRef.current = gainNode;
    playbackTimeRef.current = ctx.currentTime;
    return ctx;
  };

  const clearPlaybackQueue = () => {
    const ctx = playbackContextRef.current;

    for (const segment of playbackSegmentsRef.current) {
      segment.accounted = true;
      segment.source.onended = null;
      try {
        segment.source.stop();
      } catch {
        // ignore
      }
    }

    playbackSegmentsRef.current = [];
    if (ctx) playbackTimeRef.current = ctx.currentTime;
    syncAssistantTurnActivity();
  };

  const interruptAssistantOutput = () => {
    const hasQueuedPlayback = playbackSegmentsRef.current.length > 0;
    const currentItemId = assistantOutputItemIdRef.current;
    const responseId = activeResponseIdRef.current;

    if (!hasQueuedPlayback && !turnInFlightRef.current) return;

    if (responseId || turnInFlightRef.current) {
      sendEvent(
        responseId
          ? { type: "response.cancel", response_id: responseId }
          : { type: "response.cancel" },
      );
    }

    const ctx = playbackContextRef.current;
    const now = ctx?.currentTime ?? 0;
    let playedAudioMs = assistantPlayedAudioMsRef.current;

    for (const segment of playbackSegmentsRef.current) {
      if (segment.accounted || segment.itemId !== currentItemId) continue;
      const playedSeconds = Math.max(
        0,
        Math.min(now, segment.endTime) - segment.startTime,
      );
      playedAudioMs += Math.round(playedSeconds * 1000);
      segment.accounted = true;
    }

    clearPlaybackQueue();

    if (currentItemId && playedAudioMs > 0) {
      sendEvent({
        type: "conversation.item.truncate",
        item_id: currentItemId,
        content_index: 0,
        audio_end_ms: playedAudioMs,
      });
    }

    assistantPlayedAudioMsRef.current = playedAudioMs;
    pendingConclusionRef.current = null;
    void ensureCaptureGraph().catch(() => {
      patchVoiceChatController({
        error: "Mikrofon konnte nicht erneut aktiviert werden.",
      });
    });
    resetAssistantResponseState();
  };

  const schedulePcm16Playback = async (
    pcm16: Int16Array,
    itemId: string | null,
  ) => {
    const ctx = ensurePlaybackContext();
    const buffer = ctx.createBuffer(1, pcm16.length, targetSampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm16.length; i++) channel[i] = pcm16[i] / 0x8000;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(playbackGainRef.current ?? ctx.destination);

    const startAt = Math.max(playbackTimeRef.current, ctx.currentTime);
    const durationMs = Math.round(buffer.duration * 1000);
    const segment = {
      itemId,
      source,
      startTime: startAt,
      endTime: startAt + buffer.duration,
      durationMs,
      accounted: false,
    };

    source.onended = () => {
      if (
        !segment.accounted &&
        segment.itemId === assistantOutputItemIdRef.current
      ) {
        assistantPlayedAudioMsRef.current += segment.durationMs;
        segment.accounted = true;
      }
      playbackSegmentsRef.current = playbackSegmentsRef.current.filter(
        (entry) => entry !== segment,
      );
      syncAssistantTurnActivity();

      finalizeConclusionIfReady();
    };

    playbackSegmentsRef.current.push(segment);
    syncAssistantTurnActivity();
    source.start(startAt);
    playbackTimeRef.current = startAt + buffer.duration;
  };

  const executeDeviceAssistantFunctionCalls = async (
    functionCalls: CompletedRealtimeFunctionCall[],
  ) => {
    let handledAnyCall = false;
    let shouldEndSession = false;
    const epoch = sessionEpochRef.current;

    for (const functionCall of functionCalls) {
      if (handledFunctionCallIdsRef.current.has(functionCall.callId)) {
        continue;
      }

      handledFunctionCallIdsRef.current.add(functionCall.callId);
      handledAnyCall = true;

      let toolResult: DeviceAssistantToolResult;
      try {
        toolResult = deviceAssistantToolCallRef.current
          ? await deviceAssistantToolCallRef.current({
              name: functionCall.name,
              arguments: functionCall.arguments,
            })
          : {
              output: {
                ok: false,
                error: "Die Geräteaktion ist nicht verfügbar.",
              },
            };
      } catch (toolError) {
        console.error("Device assistant tool failed:", toolError);
        toolResult = {
          output: {
            ok: false,
            error: "Die Geräteaktion konnte nicht ausgeführt werden.",
          },
        };
      }

      if (!sessionActiveRef.current || epoch !== sessionEpochRef.current) return;
      sendEvent({
        type: "conversation.item.create",
        item: {
          type: "function_call_output",
          call_id: functionCall.callId,
          output: JSON.stringify(toolResult.output),
        },
      });

      shouldEndSession ||= Boolean(toolResult.endSession);
    }

    if (!handledAnyCall) return;

    if (shouldEndSession) {
      window.setTimeout(() => {
        if (epoch === sessionEpochRef.current) stopSession();
      }, 50);
      return;
    }

    turnInFlightRef.current = true;
    assistantResponsePendingRef.current = true;
    activeResponseModeRef.current = "spoken";
    syncAssistantTurnActivity();
    patchVoiceChatController({ isWaiting: true });
    sendEvent({ type: "response.create" });
  };

  const handleRealtimeMessage = async (raw: MessageEvent) => {
    const epoch = sessionEpochRef.current;
    let text: string | null = null;

    if (typeof raw.data === "string") {
      text = raw.data;
    } else if (raw.data instanceof ArrayBuffer) {
      text = new TextDecoder("utf-8").decode(new Uint8Array(raw.data));
    } else if (raw.data instanceof Blob) {
      text = await raw.data.text();
    } else {
      try {
        text = String(raw.data);
      } catch {
        text = null;
      }
    }

    if (!text || !sessionActiveRef.current || epoch !== sessionEpochRef.current) return;

    let msg: Record<string, any>;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }

    if (msg?.type === "error") {
      console.error("Realtime API error:", msg?.error || msg);
      stopSession();
      patchVoiceChatController({
        error: "Die Sprachassistenz hat einen Fehler gemeldet.",
        isConnecting: false,
        isWaiting: false,
      });
      return;
    }

    if (
      msg?.type === "input_audio_buffer.speech_started" ||
      msg?.type?.includes("speech_started")
    ) {
      inactivityRef.current?.speechStarted();
      patchVoiceChatController({ isSpeaking: true, lastUserText: null });
      partialUserTextRef.current = { itemId: "", text: "" };
      interruptAssistantOutput();
      return;
    }

    if (
      msg?.type === "input_audio_buffer.speech_stopped" ||
      msg?.type?.includes("speech_stopped") ||
      msg?.type?.includes("speech_ended")
    ) {
      inactivityRef.current?.speechStopped();
      patchVoiceChatController({ isSpeaking: false, inputLevel: 0 });
      return;
    }

    if (msg?.type === "response.created") {
      if (activeResponseModeRef.current === "spoken") {
        currentAiTextRef.current = "";
        patchVoiceChatController({ lastAiText: null });
      }
      assistantResponsePendingRef.current = true;
      suppressAssistantAudioRef.current =
        activeResponseModeRef.current === "summary_check";
      syncAssistantTurnActivity();
    }

    if (
      msg?.type === "response.output_item.added" &&
      msg?.item?.role === "assistant"
    ) {
      activeResponseIdRef.current = msg?.response_id ?? null;
      assistantResponsePendingRef.current = true;
      suppressAssistantAudioRef.current =
        activeResponseModeRef.current === "summary_check";
      syncAssistantTurnActivity();
      if (msg?.item?.id && assistantOutputItemIdRef.current !== msg.item.id) {
        assistantOutputItemIdRef.current = msg.item.id;
        assistantPlayedAudioMsRef.current = 0;
      }
    }

    if (msg?.type === "conversation.item.input_audio_transcription.delta" && typeof msg.delta === "string") {
      inactivityRef.current?.transcript(msg.delta, false);
      const itemId = String(msg.item_id || "");
      const previous = partialUserTextRef.current;
      const text = (previous.itemId === itemId ? previous.text : "") + msg.delta;
      partialUserTextRef.current = { itemId, text };
      patchVoiceChatController({ lastUserText: text });
    }
    if (msg?.type === "conversation.item.input_audio_transcription.completed") {
      inactivityRef.current?.transcript(String(msg.transcript || msg.text || ""), true);
    } else if (msg?.type === "conversation.item.input_audio_transcription.failed") {
      inactivityRef.current?.transcript("", true);
    }
    const maybeUserText =
      (msg?.type?.includes("input_audio_transcription") ||
        msg?.type?.includes("conversation.item.input_audio_transcription")) &&
      (msg?.transcript || msg?.text);
    if (typeof maybeUserText === "string" && maybeUserText.trim()) {
      setVoiceChatController((current) => ({
        ...current,
        lastUserText: maybeUserText,
        conversationHistory: [
          ...current.conversationHistory,
          { role: "user", text: maybeUserText },
        ],
      }));
    }

    const maybeAssistantText =
      msg?.type === "response.text.delta" ||
      msg?.type === "response.output_text.delta" ||
      msg?.type?.includes("output_text") ||
      msg?.type?.includes("response.text") ||
      (msg?.type === "response.audio_transcript.delta" ||
        msg?.type === "response.output_audio_transcript.delta")
        ? msg?.delta || msg?.text || msg?.transcript
        : null;
    if (typeof maybeAssistantText === "string" && maybeAssistantText.length) {
      if (activeResponseModeRef.current === "summary_check") {
        hiddenAiTextRef.current = `${hiddenAiTextRef.current}${maybeAssistantText}`;
      } else {
        currentAiTextRef.current += maybeAssistantText;
        patchVoiceChatController({ lastAiText: currentAiTextRef.current.trim() });
      }
    }

    if (msg?.type === "response.completed" || msg?.type === "response.done") {
      if (msg?.response?.status === "failed") {
        console.error("Realtime response failed:", msg.response.status_details);
        stopSession();
        patchVoiceChatController({ error: "Die Sprachassistenz konnte keine Antwort erzeugen." });
        return;
      }
      const functionCalls =
        purpose === "device-assistant" ? completedFunctionCalls(msg) : [];
      if (functionCalls.length > 0) {
        toolCallInFlightRef.current = true;
        currentAiTextRef.current = "";
        hiddenAiTextRef.current = "";
        patchVoiceChatController({ lastAiText: null });
        resetAssistantResponseState();
        try {
          await executeDeviceAssistantFunctionCalls(functionCalls);
        } finally {
          if (epoch === sessionEpochRef.current) {
            toolCallInFlightRef.current = false;
            syncAssistantTurnActivity();
          }
        }
        return;
      }

      const wasCancelled = msg?.response?.status === "cancelled";
      const responseMode = activeResponseModeRef.current;

      if (responseMode === "summary_check") {
        const hiddenText = hiddenAiTextRef.current.trim();
        const { shouldConclude, conclusionText } =
          parseSummaryCheckResponse(hiddenText);
        if (!wasCancelled && shouldConclude && conclusionText) {
          pendingConclusionRef.current = conclusionText;
        }
      } else {
        const aiText = currentAiTextRef.current;
        if (aiText && aiText.trim() && !wasCancelled) {
          setVoiceChatController((current) => ({
            ...current,
            conversationHistory: [
              ...current.conversationHistory,
              { role: "assistant", text: aiText },
            ],
          }));
        }
      }

      currentAiTextRef.current = "";
      hiddenAiTextRef.current = "";
      if (responseMode !== "spoken" && !playbackSegmentsRef.current.length) {
        patchVoiceChatController({ lastAiText: null });
      }

      try {
        sendEvent({ type: "input_audio_buffer.clear" });
      } catch {
        // ignore
      }

      resetAssistantResponseState({
        clearDisplayedText: !playbackSegmentsRef.current.length && !pendingConclusionRef.current,
      });
      finalizeConclusionIfReady();

      if (
        purpose === "medication" &&
        responseMode === "spoken" &&
        !wasCancelled &&
        !pendingConclusionRef.current &&
        conversationHistoryRef.current.some(
          (message) => message.role === "user",
        )
      ) {
        requestSummaryCheck();
      }
    }

    const audioB64 =
      msg?.type === "response.output_audio.delta" ||
      msg?.type === "response.audio.delta" ||
      msg?.type?.includes("audio.delta")
        ? msg?.delta
        : msg?.audio;
    if (
      !suppressAssistantAudioRef.current &&
      typeof audioB64 === "string" &&
      audioB64.length > 0
    ) {
      try {
        const bin = atob(audioB64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const pcm16 = new Int16Array(bytes.buffer);
        if (msg?.item_id && assistantOutputItemIdRef.current !== msg.item_id) {
          assistantOutputItemIdRef.current = msg.item_id;
          assistantPlayedAudioMsRef.current = 0;
        }
        void schedulePcm16Playback(
          pcm16,
          msg?.item_id ?? assistantOutputItemIdRef.current,
        );
      } catch {
        // ignore
      }
    }
  };

  const start = async () => {
    if (sessionActiveRef.current) return;
    const sessionEpoch = sessionEpochRef.current + 1;
    sessionEpochRef.current = sessionEpoch;
    sessionActiveRef.current = true;
    patchVoiceChatController({
      error: null,
      lastAiText: null,
      lastUserText: null,
      conversationHistory: [],
      conclusion: null,
      endedReason: null,
    });
    logSentRef.current = false;
    resetSessionState();
    clearPlaybackQueue();

    if (!navigator.mediaDevices?.getUserMedia) {
      sessionActiveRef.current = false;
      patchVoiceChatController({
        error: "Mikrofon wird in diesem Browser nicht unterstützt.",
      });
      return;
    }

    try {
      patchVoiceChatController({ isConnecting: true });
      const playbackContext = ensurePlaybackContext();
      await applyAudioOutput(playbackContext, globalSettings?.audioOutputDeviceId);
      if (playbackContext.state === "suspended") await playbackContext.resume();
      if (!sessionActiveRef.current || sessionEpoch !== sessionEpochRef.current) return;
      const socket = await ensureSocket(sessionEpoch);
      if (
        !socket ||
        !sessionActiveRef.current ||
        sessionEpoch !== sessionEpochRef.current
      ) {
        return;
      }
      const captureReady = await ensureCaptureGraph(sessionEpoch);
      if (
        !captureReady ||
        !sessionActiveRef.current ||
        sessionEpoch !== sessionEpochRef.current
      ) {
        return;
      }

      patchVoiceChatController({
        autoStartSignal: 0,
        isConnecting: false,
        isRecording: true,
      });
      sessionStartedRef.current = true;
      inactivityRef.current?.dispose();
      inactivityRef.current = createConversationInactivityMonitor(() => {
        if (!sessionActiveRef.current || sessionEpoch !== sessionEpochRef.current) return;
        stop("inactivity");
      });
      syncAssistantTurnActivity();
      onSessionStateChange?.("started");

      requestInitialAssistantQuestion();
    } catch (e) {
      if (sessionEpoch !== sessionEpochRef.current) return;
      stopSession();
      console.error(e);
      patchVoiceChatController({
        error:
          e instanceof Error && e.message.startsWith("ws")
            ? "Die Sprachverbindung konnte nicht aufgebaut werden."
            : e instanceof Error
              ? e.message
              : "Kein Mikrofonzugriff möglich.",
        isConnecting: false,
      });
    }
  };

  const stopSession = () => {
    sessionActiveRef.current = false;
    sessionEpochRef.current += 1;
    inactivityRef.current?.dispose();
    inactivityRef.current = null;
    void stopCaptureGraph();
    const socket = socketRef.current;
    try {
      if (socket) {
        intentionalSocketClosuresRef.current.add(socket);
        socket.close();
      }
    } catch {
      // ignore
    } finally {
      if (socketRef.current === socket) socketRef.current = null;
    }

    try {
      clearPlaybackQueue();
      void playbackContextRef.current?.close().catch(() => undefined);
    } catch {
      // ignore
    } finally {
      playbackContextRef.current = null;
      playbackGainRef.current = null;
    }

    resetSessionState();

    if (sessionStartedRef.current) {
      sessionStartedRef.current = false;
      onSessionStateChange?.("stopped");
    }
  };

  const stop = (reason?: "inactivity") => {
    // Stop ends the open dialog session.
    if (purpose === "medication" && !logSentRef.current) {
      logSentRef.current = true;
      sendLog({
        type: "chat",
        meta: {
          messages: conversationHistoryRef.current,
          status: "stopped",
          ...(reason ? { reason } : {}),
        },
      });
    }
    stopSession();
    patchVoiceChatController({ endedReason: reason ?? null });
  };

  const cleanupAll = () => {
    try {
      stopSession();
    } catch {
      // ignore
    }
  };

  return null;
}
