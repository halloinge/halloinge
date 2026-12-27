import { readSharedPoint, type SharedPoint } from "./pointing";
import { getCameraUserMedia } from "@/lib/cameraActivity";
import { preferredCameraConstraints } from "@/lib/cameraControl";
import { createCameraDirector } from "./cameraDirector";
import { TelevisionSwitch } from "./TelevisionSwitch";
import { parseCameraFraming, ROOM_FRAMING } from "./cameraFraming";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useGlobal } from "../Wrapper/GlobalProvider";
import {
  callContactFromSignal,
  findCallContact,
  normalizedCallContacts,
  type CallContact,
} from "./contacts";
import { pauseBackgroundCamera, resumeBackgroundCamera } from "./mediaSession";
import { resolveCompanionCallConnection } from "./signalingConfig";
import { runtimeConfig } from "@/lib/runtimeConfig";
import { getDeviceCredential } from "@/lib/devicePairing";
import { useGetDeviceSettingsQuery } from "@/store/deviceSettingsApi";
import type { Call as TwilioCall } from "@twilio/voice-sdk";
import { PhoneDeviceSession } from "./phoneDeviceSession";
import {
  createOutboundPhonePermit,
  fetchTwilioDeviceToken,
  releaseOutboundPhonePermit,
} from "@/lib/telephony";
import {
  isPhotoHuntMessage,
  type PhotoHuntMessage,
} from "../PhotoTreasureHunt/tasks";
import {
  isMusicSessionMessage,
  type MusicSessionMessage,
} from "../MusicMaking/musicProtocol";
import {
  isWordGuessMessage,
  type WordGuessMessage,
} from "../WordGuess/wordGuessProtocol";
import {
  EMPTY_PAINTING_SESSION,
  isPaintingSessionMessage,
  reducePaintingSession,
  type PaintingSessionMessage,
  type PaintingSessionState,
} from "../PaintingApp/paintingProtocol";
import {
  EMPTY_SUDOKU_SESSION,
  isSudokuSessionMessage,
  reduceSudokuSession,
  type SudokuSessionMessage,
  type SudokuSessionState,
} from "../Sudoku/sudokuProtocol";
import { useDeviceControl } from "../DeviceControl";
import {
  ConferenceMesh,
  type ConferenceParticipant,
  type ConferenceRemoteStream,
} from "./conferenceMesh";
import {
  isVideoCallAutoAcceptEnabled,
  VIDEO_CALL_AUTO_ACCEPT_DELAY_MS,
} from "./videoCallSettings";
import {
  VideoCallContext,
  type CallState,
  type VideoCallContextValue,
} from "./context";

type SignalType =
  | "call"
  | "accept"
  | "reject"
  | "offer"
  | "answer"
  | "ice"
  | "hangup"
  | "busy"
  | "unavailable"
  | "room-participants"
  | "participant-joined"
  | "participant-left";

type SignalMessage = {
  type: SignalType | "ready" | "room-join" | "room-leave" | "error";
  from?: string;
  to?: string;
  callId?: string;
  name?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit | null;
  participant?: ConferenceParticipant;
  participants?: ConferenceParticipant[];
  code?: string;
};

type CallDirection = "incoming" | "outgoing";

type PendingLocalStreamRequest = {
  promise: Promise<MediaStream>;
  ownerEpoch: number | null;
};

const REMOTE_CONTROL_CHANNEL_LABEL = "memo.remote-control.v1";

type DisplayMediaOptionsWithTabHints = DisplayMediaStreamOptions & {
  preferCurrentTab?: boolean;
  selfBrowserSurface?: "include" | "exclude";
};

const IDLE_CALL: CallState = {
  phase: "idle",
  contact: null,
  callId: null,
  isMock: false,
};

const VOICE_RELEASE_DELAY_MS = 200;
const OUTGOING_CALL_TIMEOUT_MS = 45_000;
const INCOMING_CALL_TIMEOUT_MS = 60_000;
const NEGOTIATION_TIMEOUT_MS = 30_000;
const DISCONNECTED_TIMEOUT_MS = 12_000;
const SIGNALING_UNAVAILABLE_MESSAGE =
  "Die Anruffunktion ist gerade nicht verbunden. Versuche es bitte gleich noch einmal.";

class StaleCallError extends Error {
  constructor() {
    super("Call is no longer current");
    this.name = "StaleCallError";
  }
}

class SignalingUnavailableError extends Error {
  constructor() {
    super(SIGNALING_UNAVAILABLE_MESSAGE);
    this.name = "SignalingUnavailableError";
  }
}

function createCallId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `call-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getCompanionCallConnection() {
  const credential = getDeviceCredential();
  return resolveCompanionCallConnection({
    companionDeviceToken: credential?.deviceApiKey || "",
    deviceId: credential?.deviceId || "",
    browserLocation: window.location.href,
  });
}

function getIceServers(): RTCIceServer[] {
  const configuredServers = runtimeConfig.webRtcIceServers;
  if (configuredServers) {
    try {
      const parsed = JSON.parse(configuredServers) as RTCIceServer[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // Fall through to the safe public STUN default.
    }
  }

  return [{ urls: "stun:stun.l.google.com:19302" }];
}

function friendlyMediaError(error: unknown) {
  if (error instanceof SignalingUnavailableError) {
    return SIGNALING_UNAVAILABLE_MESSAGE;
  }

  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Erlaube bitte Kamera und Mikrofon für den Videoanruf.";
    }
    if (
      error.name === "NotFoundError" ||
      error.name === "DevicesNotFoundError"
    ) {
      return "Kamera oder Mikrofon wurde nicht gefunden.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "Kamera oder Mikrofon wird gerade von einer anderen Anwendung benutzt.";
    }
    if (error.name === "AbortError") {
      return "Kamera oder Mikrofon konnte nicht gestartet werden. Versuche es bitte noch einmal.";
    }
    if (error.name === "OverconstrainedError") {
      return "Die ausgewählte Kamera oder das Mikrofon ist nicht mehr verfügbar.";
    }
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return "Dieser Browser unterstützt Videoanrufe nicht.";
  }

  return "Der Videoanruf konnte nicht gestartet werden.";
}

function friendlyPhoneError(error: unknown) {
  const message = error instanceof Error ? error.message.trim() : "";
  if (message) return message;
  return "Der Telefonanruf konnte nicht hergestellt werden.";
}

function normalizedCoordinate(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : null;
}

function normalizedScroll(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(2, Math.max(-2, value))
    : null;
}

function remoteClickTarget(x: number, y: number): HTMLElement | null {
  const target = document.elementFromPoint(
    Math.round(x * window.innerWidth),
    Math.round(y * window.innerHeight),
  );
  if (!(target instanceof Element)) return null;

  return (
    target.closest<HTMLElement>(
      "button, a, input, select, textarea, summary, [role='button'], [data-remote-control-target]",
    ) || (target instanceof HTMLElement ? target : null)
  );
}

function dispatchRemoteClick(x: number, y: number) {
  const target = remoteClickTarget(x, y);
  if (!target || target.closest("[data-remote-control-disabled='true']")) {
    return;
  }

  const clientX = Math.round(x * window.innerWidth);
  const clientY = Math.round(y * window.innerHeight);
  const eventInit: MouseEventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX,
    clientY,
    button: 0,
    buttons: 1,
    view: window,
  };
  try {
    target.focus({ preventScroll: true });
  } catch {
    // Some non-form elements cannot receive focus.
  }
  if (typeof PointerEvent !== "undefined") {
    target.dispatchEvent(new PointerEvent("pointerdown", eventInit));
  }
  target.dispatchEvent(new MouseEvent("mousedown", eventInit));
  if (typeof PointerEvent !== "undefined") {
    target.dispatchEvent(new PointerEvent("pointerup", eventInit));
  }
  target.dispatchEvent(new MouseEvent("mouseup", eventInit));
  // HTMLElement.click() also performs the expected default action for native
  // controls such as links, checkboxes and buttons.
  target.click();
}

function dispatchRemoteScroll(x: number, y: number, dx: number, dy: number) {
  const target = remoteClickTarget(x, y);
  let scrollTarget: HTMLElement | null = target;
  while (scrollTarget) {
    const styles = window.getComputedStyle(scrollTarget);
    if (
      /(auto|scroll)/.test(styles.overflowY) &&
      scrollTarget.scrollHeight > scrollTarget.clientHeight
    ) {
      scrollTarget.scrollBy({
        left: dx * scrollTarget.clientWidth,
        top: dy * scrollTarget.clientHeight,
        behavior: "auto",
      });
      return;
    }
    scrollTarget = scrollTarget.parentElement;
  }
  window.scrollBy({
    left: dx * window.innerWidth,
    top: dy * window.innerHeight,
    behavior: "auto",
  });
}

export function VideoCallProvider({ children }: { children: ReactNode }) {
  const {
    data: deviceSettings,
    isLoading: contactsLoading,
    isError: contactsLoadFailed,
    refetch: refetchDeviceSettings,
  } = useGetDeviceSettingsQuery();
  const dataSaver = deviceSettings?.deviceUi?.dataSaver === true;
  const { displayName, globalSettings, setVoiceChatController } = useGlobal();
  const { playbackVolumePercent: effectiveVolumePercent } = useDeviceControl();
  const [callState, setCallStateInternal] = useState<CallState>(IDLE_CALL);
  const showOnTv = !callState.isMock && callState.contact?.kind === "memo" &&
    ["incoming", "outgoing", "connecting", "active"].includes(callState.phase);
  const contacts = useMemo(
    () => normalizedCallContacts(deviceSettings?.call?.contacts),
    [deviceSettings?.call?.contacts],
  );
  const contactsError =
    contactsLoadFailed && !deviceSettings
      ? "Die Anruf-Kontakte konnten nicht geladen werden. Prüfe bitte die Verbindung."
      : null;
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [captionChannel, setCaptionChannel] = useState<RTCDataChannel | null>(null);
  const [conferenceStreams, setConferenceStreams] =
    useState<ConferenceRemoteStream[]>([]);
  const [participants, setParticipants] = useState<CallContact[]>([]);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [canReceiveRemoteControl, setCanReceiveRemoteControl] = useState(false);
  const [isRemoteControlEnabled, setIsRemoteControlEnabled] = useState(false);
  const [isCallMinimized, setIsCallMinimized] = useState(false);
  const [photoHuntMessage, setPhotoHuntMessage] =
    useState<PhotoHuntMessage | null>(null);
  const [musicMessage, setMusicMessage] =
    useState<MusicSessionMessage | null>(null);
  const [wordGuessMessage, setWordGuessMessage] =
    useState<WordGuessMessage | null>(null);
  const [paintingMessage, setPaintingMessage] =
    useState<PaintingSessionMessage | null>(null);
  const [paintingSession, setPaintingSession] =
    useState<PaintingSessionState>(EMPTY_PAINTING_SESSION);
  const [sudokuMessage, setSudokuMessage] =
    useState<SudokuSessionMessage | null>(null);
  const [sudokuSession, setSudokuSession] =
    useState<SudokuSessionState>(EMPTY_SUDOKU_SESSION);
  const callStateRef = useRef<CallState>(IDLE_CALL);
  const contactsRef = useRef<readonly CallContact[]>([]);
  const cameraDirectorRef = useRef<ReturnType<typeof createCameraDirector> | null>(null);
  const cameraFramingRef = useRef({ ...ROOM_FRAMING });
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const controlChannelRef = useRef<RTCDataChannel | null>(null);
  const canReceiveRemoteControlRef = useRef(false);
  const remoteControlEnabledRef = useRef(false);
  const isCallMinimizedRef = useRef(false);
  const [shareRequested, setShareRequested] = useState(false);
  const [sharedPoint, setSharedPoint] = useState<SharedPoint | null>(null);
  useEffect(() => {
    if (!sharedPoint) return;
    const timeout = window.setTimeout(() => setSharedPoint(null), 4500);
    return () => window.clearTimeout(timeout);
  }, [sharedPoint]);
  const stopScreenShareRef = useRef<() => Promise<void>>(async () => {});
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const phoneSessionRef = useRef<PhoneDeviceSession | null>(null);
  const phoneCallRef = useRef<TwilioCall | null>(null);
  const phoneRemoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const phoneVolumeRef = useRef(effectiveVolumePercent / 100);
  const pendingPhonePermitRef = useRef<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const iceQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const callEpochRef = useRef(0);
  const callDirectionRef = useRef<CallDirection | null>(null);
  const acceptedCallIdRef = useRef<string | null>(null);
  const mediaSessionEpochRef = useRef<number | null>(null);
  const localStreamRequestRef = useRef<PendingLocalStreamRequest | null>(null);
  const callTimeoutRef = useRef<number | null>(null);
  const autoAcceptTimeoutRef = useRef<number | null>(null);
  const disconnectTimeoutRef = useRef<number | null>(null);
  const signalHandlerRef = useRef<(message: SignalMessage) => void>(() => {});
  const acceptCallRef = useRef<() => Promise<void>>(async () => {});
  const conferenceMeshRef = useRef<ConferenceMesh | null>(null);
  const conferenceAudioRef = useRef(new Map<string, HTMLAudioElement>());
  const callAudioSuppressedRef = useRef(false);
  const joinedRoomRef = useRef(false);
  const meetingRef = useRef<{ callId: string; others: string[] } | null>(null);
  const pendingInvitesRef = useRef(new Map<string, CallContact>());
  const localUserId = getCompanionCallConnection()?.userId || "";
  const autoAcceptVideoCalls = isVideoCallAutoAcceptEnabled(
    globalSettings?.autoAcceptVideoCalls,
  );
  phoneVolumeRef.current = effectiveVolumePercent / 100;

  useEffect(() => {
    if (phoneRemoteAudioRef.current) {
      phoneRemoteAudioRef.current.volume = phoneVolumeRef.current;
    }
  }, [effectiveVolumePercent]);

  useEffect(() => {
    const activeIds = new Set(conferenceStreams.map(({ id }) => id));
    conferenceAudioRef.current.forEach((audio, id) => {
      if (activeIds.has(id)) return;
      audio.pause();
      audio.srcObject = null;
      conferenceAudioRef.current.delete(id);
    });
    conferenceStreams.forEach(({ id, stream }) => {
      let audio = conferenceAudioRef.current.get(id);
      if (!audio) {
        audio = new Audio();
        audio.autoplay = true;
        conferenceAudioRef.current.set(id, audio);
      }
      audio.volume = effectiveVolumePercent / 100;
      audio.muted = callAudioSuppressedRef.current;
      if (audio.srcObject !== stream) audio.srcObject = stream;
      void audio.play().catch(() => undefined);
    });
  }, [conferenceStreams, effectiveVolumePercent]);

  useEffect(() => () => {
    conferenceAudioRef.current.forEach((audio) => {
      audio.pause();
      audio.srcObject = null;
    });
    conferenceAudioRef.current.clear();
  }, []);

  const setCallState = useCallback(
    (next: CallState | ((previous: CallState) => CallState)) => {
      const resolved =
        typeof next === "function" ? next(callStateRef.current) : next;
      callStateRef.current = resolved;
      setCallStateInternal(resolved);
    },
    [],
  );

  const refreshContacts = useCallback(async () => {
    await refetchDeviceSettings();
  }, [refetchDeviceSettings]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  const isCurrentCall = useCallback((callId: string, epoch: number) => {
    return (
      callEpochRef.current === epoch &&
      callStateRef.current.callId === callId &&
      callDirectionRef.current !== null
    );
  }, []);

  const assertCurrentCall = useCallback(
    (callId: string, epoch: number) => {
      if (!isCurrentCall(callId, epoch)) throw new StaleCallError();
    },
    [isCurrentCall],
  );

  const clearCallTimeout = useCallback(() => {
    if (callTimeoutRef.current !== null) {
      window.clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
  }, []);

  const clearAutoAcceptTimeout = useCallback(() => {
    if (autoAcceptTimeoutRef.current === null) return;
    window.clearTimeout(autoAcceptTimeoutRef.current);
    autoAcceptTimeoutRef.current = null;
  }, []);

  const clearDisconnectTimeout = useCallback(() => {
    if (disconnectTimeoutRef.current !== null) {
      window.clearTimeout(disconnectTimeoutRef.current);
      disconnectTimeoutRef.current = null;
    }
  }, []);

  const sendRemoteControlStatus = useCallback(() => {
    cameraDirectorRef.current?.setSuspended(Boolean(screenStreamRef.current));
    const channel = controlChannelRef.current;
    if (!channel || channel.readyState !== "open") return;
    try {
      channel.send(
        JSON.stringify({
          type: "remote-control.status",
          cameraFraming: cameraDirectorRef.current ? cameraFramingRef.current : null,
          available: canReceiveRemoteControlRef.current,
          pointing: canReceiveRemoteControlRef.current && !remoteControlEnabledRef.current,
          enabled: remoteControlEnabledRef.current,
          minimized: isCallMinimizedRef.current,
          sharing: Boolean(screenStreamRef.current),
        }),
      );
    } catch {
      // The call can close while a status update is being sent.
    }
  }, []);

  const setCallMinimized = useCallback(
    (minimized: boolean) => {
      isCallMinimizedRef.current = minimized;
      setIsCallMinimized(minimized);
      sendRemoteControlStatus();
    },
    [sendRemoteControlStatus],
  );

  const setRemoteControlEnabled = useCallback(
    (enabled: boolean) => {
      const next = Boolean(
        enabled &&
        canReceiveRemoteControlRef.current &&
        screenStreamRef.current &&
        callStateRef.current.phase === "active",
      );
      setSharedPoint(null);
      remoteControlEnabledRef.current = next;
      setIsRemoteControlEnabled(next);
      sendRemoteControlStatus();
    },
    [sendRemoteControlStatus],
  );

  const resetRemoteControl = useCallback(() => {
    setShareRequested(false);
    setSharedPoint(null);
    canReceiveRemoteControlRef.current = false;
    remoteControlEnabledRef.current = false;
    setCanReceiveRemoteControl(false);
    setIsRemoteControlEnabled(false);
    sendRemoteControlStatus();
  }, [sendRemoteControlStatus]);

  const handleRemoteControlMessage = useCallback(
    (event: MessageEvent) => {
      if (typeof event.data !== "string") return;

      try {
        const message = JSON.parse(event.data) as Record<string, unknown>;

        if (message.type === "camera-framing.set") {
          const framing = parseCameraFraming(message.framing);
          if (framing && callStateRef.current.phase === "active" && cameraDirectorRef.current && !screenStreamRef.current) {
            cameraDirectorRef.current.setFraming(framing);
            cameraFramingRef.current = framing;
            sendRemoteControlStatus();
          }
          return;
        }

        if (message.type === "device-call.minimize") {
          if (callStateRef.current.phase === "active") {
            setCallMinimized(true);
          }
          return;
        }

        if (message.type === "device-call.restore") {
          setCallMinimized(false);
          return;
        }

        if (message.type === "device-screen-share.start") {
          if (callStateRef.current.phase === "active" && !screenStreamRef.current) {
            setCallMinimized(false);
            setShareRequested(true);
          }
          return;
        }

        if (message.type === "device-screen-share.stop") {
          void stopScreenShareRef.current();
          return;
        }

        if (message.type === "remote-control.set-enabled") {
          // A peer may relinquish control. Only the local user may grant it.
          if (message.enabled === false) setRemoteControlEnabled(false);
          return;
        }

        if (message.type === "remote-control.point") {
          const point = readSharedPoint(message, Boolean(screenStreamRef.current) &&
            canReceiveRemoteControlRef.current && !remoteControlEnabledRef.current,
            callStateRef.current.phase === "active");
          if (point) setSharedPoint(point);
          return;
        }

        if (isPhotoHuntMessage(message)) {
          setPhotoHuntMessage(message);
          if (message.type === "photo-hunt.start") {
            setCallMinimized(true);
          } else if (
            message.type === "photo-hunt.close" ||
            message.type === "photo-hunt.stop"
          ) {
            setCallMinimized(false);
          }
          return;
        }

        if (isMusicSessionMessage(message)) {
          setMusicMessage(message);
          if (message.type === "music-session.start") {
            setCallMinimized(true);
          } else if (message.type === "music-session.stop") {
            setCallMinimized(false);
          }
          return;
        }

        if (isWordGuessMessage(message)) {
          setWordGuessMessage(message);
          if (message.type === "word-guess.start") {
            setCallMinimized(true);
          } else if (message.type === "word-guess.stop") {
            setCallMinimized(false);
          }
          return;
        }

        if (isPaintingSessionMessage(message)) {
          setPaintingMessage(message);
          setPaintingSession((current) =>
            reducePaintingSession(current, message),
          );
          if (message.type === "painting-session.start") {
            setCallMinimized(true);
          } else if (message.type === "painting-session.stop") {
            setCallMinimized(false);
          }
          return;
        }

        if (isSudokuSessionMessage(message)) {
          setSudokuMessage(message);
          setSudokuSession((current) => reduceSudokuSession(current, message));
          if (message.type === "sudoku-session.start") {
            setCallMinimized(true);
          } else if (message.type === "sudoku-session.stop") {
            setCallMinimized(false);
          }
          return;
        }

        if (!remoteControlEnabledRef.current) return;

        const x = normalizedCoordinate(message.x);
        const y = normalizedCoordinate(message.y);
        if (x === null || y === null) return;

        if (message.type === "remote-control.click") {
          dispatchRemoteClick(x, y);
          return;
        }

        if (message.type === "remote-control.scroll") {
          const dx = normalizedScroll(message.deltaX);
          const dy = normalizedScroll(message.deltaY);
          if (dx === null || dy === null) return;
          dispatchRemoteScroll(x, y, dx, dy);
        }
      } catch {
        // Ignore malformed messages from a closing or incompatible peer.
      }
    },
    [setCallMinimized, setRemoteControlEnabled, sendRemoteControlStatus],
  );

  const attachRemoteControlChannel = useCallback(
    (channel: RTCDataChannel) => {
      if (channel.label !== REMOTE_CONTROL_CHANNEL_LABEL) return;

      const previous = controlChannelRef.current;
      if (previous && previous !== channel) {
        previous.onopen = null;
        previous.onclose = null;
        previous.onmessage = null;
        previous.close();
      }

      controlChannelRef.current = channel;
      setCaptionChannel(channel);
      channel.onmessage = handleRemoteControlMessage;
      channel.onopen = () => sendRemoteControlStatus();
      channel.onclose = () => {
        if (controlChannelRef.current === channel) {
          controlChannelRef.current = null;
          setCaptionChannel(null);
          resetRemoteControl();
        }
      };
      if (channel.readyState === "open") sendRemoteControlStatus();
    },
    [handleRemoteControlMessage, resetRemoteControl, sendRemoteControlStatus],
  );

  const sendPhotoHuntMessage = useCallback((message: PhotoHuntMessage) => {
    const channel = controlChannelRef.current;
    if (channel?.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      setPhotoHuntMessage(message);
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendMusicMessage = useCallback((message: MusicSessionMessage) => {
    const channel = controlChannelRef.current;
    if (channel?.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      if (message.type !== "music-session.note") {
        setMusicMessage(message);
        setCallMinimized(message.type === "music-session.start");
      }
      return true;
    } catch {
      return false;
    }
  }, [setCallMinimized]);

  const sendWordGuessMessage = useCallback(
    (message: WordGuessMessage) => {
      const channel = controlChannelRef.current;
      if (channel?.readyState !== "open") return false;
      try {
        channel.send(JSON.stringify(message));
        setWordGuessMessage(message);
        if (message.type === "word-guess.start") {
          setCallMinimized(true);
        } else if (message.type === "word-guess.stop") {
          setCallMinimized(false);
        }
        return true;
      } catch {
        return false;
      }
    },
    [setCallMinimized],
  );

  const sendPaintingMessage = useCallback(
    (message: PaintingSessionMessage) => {
      const channel = controlChannelRef.current;
      if (channel?.readyState !== "open") return false;
      try {
        channel.send(JSON.stringify(message));
        setPaintingMessage(message);
        setPaintingSession((current) =>
          reducePaintingSession(current, message),
        );
        if (message.type === "painting-session.start") {
          setCallMinimized(true);
        } else if (message.type === "painting-session.stop") {
          setCallMinimized(false);
        }
        return true;
      } catch {
        return false;
      }
    },
    [setCallMinimized],
  );

  const sendSudokuMessage = useCallback(
    (message: SudokuSessionMessage) => {
      const channel = controlChannelRef.current;
      if (channel?.readyState !== "open") return false;
      try {
        channel.send(JSON.stringify(message));
        setSudokuMessage(message);
        setSudokuSession((current) => reduceSudokuSession(current, message));
        if (message.type === "sudoku-session.start") {
          setCallMinimized(true);
        } else if (message.type === "sudoku-session.stop") {
          setCallMinimized(false);
        }
        return true;
      } catch {
        return false;
      }
    },
    [setCallMinimized],
  );

  const setPhoneAudioSuppressed = useCallback((suppressed: boolean) => {
    callAudioSuppressedRef.current = suppressed;
    conferenceAudioRef.current.forEach((audio) => {
      audio.muted = suppressed;
    });
    if (phoneRemoteAudioRef.current) phoneRemoteAudioRef.current.muted = suppressed;
    try {
      phoneCallRef.current?.mute(suppressed);
    } catch {
      // The call may close while the voice assistant is changing ownership.
    }
  }, []);

  const stopStreams = useCallback(() => {
    cameraDirectorRef.current?.stop();
    cameraDirectorRef.current = null;
    cameraFramingRef.current = { ...ROOM_FRAMING };
    if (localStreamRequestRef.current) {
      localStreamRequestRef.current.ownerEpoch = null;
    }
    screenStreamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    localStreamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    remoteStreamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    screenStreamRef.current = null;
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    resetRemoteControl();
    setPhotoHuntMessage(null);
    setMusicMessage(null);
    setWordGuessMessage(null);
    setPaintingMessage(null);
    setPaintingSession(EMPTY_PAINTING_SESSION);
    setSudokuMessage(null);
    setSudokuSession(EMPTY_SUDOKU_SESSION);
    setIsScreenSharing(false);
    setLocalStream(null);
    setRemoteStream(null);
  }, [resetRemoteControl]);

  const closePeer = useCallback(() => {
    const channel = controlChannelRef.current;
    controlChannelRef.current = null;
    setCaptionChannel(null);
    if (channel) {
      channel.onopen = null;
      channel.onclose = null;
      channel.onmessage = null;
      channel.close();
    }
    if (peerRef.current) {
      peerRef.current.ontrack = null;
      peerRef.current.ondatachannel = null;
      peerRef.current.onicecandidate = null;
      peerRef.current.onconnectionstatechange = null;
      peerRef.current.oniceconnectionstatechange = null;
      peerRef.current.close();
      peerRef.current = null;
    }
    iceQueueRef.current = [];
  }, []);

  const stopScreenShare = useCallback(async () => {
    const screenStream = screenStreamRef.current;
    if (!screenStream) {
      resetRemoteControl();
      setIsScreenSharing(false);
      return;
    }

    screenStreamRef.current = null;
    // Revoke pointing and control before waiting on any WebRTC operations.
    resetRemoteControl();
    screenStream.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });

    const cameraStream = localStreamRef.current;
    const cameraTrack = cameraStream
      ?.getVideoTracks()
      .find((track) => track.readyState === "live");
    const videoSender = peerRef.current
      ?.getSenders()
      .find((sender) => sender.track?.kind === "video");

    try {
      if (videoSender) await videoSender.replaceTrack(cameraTrack || null);
      await conferenceMeshRef.current?.replaceVideoTrack(cameraTrack || null);
    } catch {
      // The call may have ended while the browser was stopping the share.
    } finally {
      if (!screenStreamRef.current && localStreamRef.current === cameraStream) {
        setIsScreenSharing(false);
        setLocalStream(cameraStream || null);
      }
    }
  }, [resetRemoteControl]);

  const startScreenShare = useCallback(async () => {
    const current = callStateRef.current;
    const callId = current.callId;
    const epoch = callEpochRef.current;
    const peer = peerRef.current;

    if (
      current.phase !== "active" ||
      !callId ||
      !peer ||
      screenStreamRef.current ||
      !navigator.mediaDevices?.getDisplayMedia
    ) {
      return Boolean(screenStreamRef.current);
    }

    const videoSender = peer
      .getSenders()
      .find((sender) => sender.track?.kind === "video");
    if (!videoSender) return false;

    let screenStream: MediaStream;
    try {
      // Keep the call microphone in place. Browser tab/system audio is not
      // requested here because it can otherwise echo into the ongoing call.
      const displayMediaOptions: DisplayMediaOptionsWithTabHints = {
        video: {
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
        // This is a dedicated, managed kiosk: sharing this tab lets the
        // companion control the Hallo Inge UI. Chrome otherwise hides the
        // current tab from the picker to avoid accidental mirror effects.
        selfBrowserSurface: "include",
        preferCurrentTab: true,
      };
      screenStream =
        await navigator.mediaDevices.getDisplayMedia(displayMediaOptions);
    } catch {
      // Closing the browser's share picker is a normal cancellation.
      return false;
    }

    const screenTrack = screenStream.getVideoTracks()[0];
    if (
      !screenTrack ||
      !isCurrentCall(callId, epoch) ||
      peerRef.current !== peer
    ) {
      screenStream.getTracks().forEach((track) => track.stop());
      return false;
    }

    // Coordinate mapping is reliable only when the caller shares this browser
    // tab. A monitor/window capture can include browser chrome or other apps,
    // so it deliberately remains view-only.
    const canReceiveControl =
      screenTrack.getSettings().displaySurface === "browser";

    screenStreamRef.current = screenStream;
    screenTrack.onended = () => {
      if (screenStreamRef.current === screenStream) {
        void stopScreenShare();
      }
    };

    try {
      await videoSender.replaceTrack(screenTrack);
      await conferenceMeshRef.current?.replaceVideoTrack(screenTrack);
    } catch {
      if (screenStreamRef.current === screenStream) {
        screenStreamRef.current = null;
      }
      screenStream.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      return false;
    }

    if (
      screenStreamRef.current !== screenStream ||
      !isCurrentCall(callId, epoch) ||
      peerRef.current !== peer
    ) {
      if (screenStreamRef.current === screenStream) {
        screenStreamRef.current = null;
      }
      screenStream.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      return false;
    }

    canReceiveRemoteControlRef.current = canReceiveControl;
    remoteControlEnabledRef.current = false;
    setCanReceiveRemoteControl(canReceiveControl);
    setIsRemoteControlEnabled(false);
    // Show the actual controls being discussed, rather than a mirror of the call.
    if (canReceiveControl) setCallMinimized(true);
    else sendRemoteControlStatus();
    setLocalStream(screenStream);
    setIsScreenSharing(true);
    return true;
  }, [isCurrentCall, sendRemoteControlStatus, setCallMinimized, stopScreenShare]);

  stopScreenShareRef.current = stopScreenShare;

  const cleanUpCall = useCallback(() => {
    const activeCallId = callStateRef.current.callId;
    if (joinedRoomRef.current && activeCallId && socketRef.current?.readyState === WebSocket.OPEN) {
      try {
        socketRef.current.send(JSON.stringify({ type: "room-leave", callId: activeCallId }));
      } catch {
        // The signaling connection may close together with the call.
      }
    }
    joinedRoomRef.current = false;
    meetingRef.current = null;
    pendingInvitesRef.current.clear();
    conferenceMeshRef.current?.closeAll();
    const pendingPermit = pendingPhonePermitRef.current;
    pendingPhonePermitRef.current = null;
    if (pendingPermit) void releaseOutboundPhonePermit(pendingPermit).catch(() => undefined);
    const phoneCall = phoneCallRef.current;
    phoneCallRef.current = null;
    phoneRemoteAudioRef.current = null;
    if (phoneCall) {
      phoneCall.removeAllListeners();
      try {
        if (
          phoneCall.direction === "INCOMING" &&
          phoneCall.status() === "pending"
        ) phoneCall.reject();
        else phoneCall.disconnect();
      } catch {
        // The SDK may already have closed the media connection.
      }
    }
    callEpochRef.current += 1;
    callDirectionRef.current = null;
    acceptedCallIdRef.current = null;
    if (mediaSessionEpochRef.current !== null) {
      mediaSessionEpochRef.current = null;
      resumeBackgroundCamera();
    }
    clearCallTimeout();
    clearAutoAcceptTimeout();
    clearDisconnectTimeout();
    closePeer();
    stopStreams();
    setConferenceStreams([]);
    setParticipants([]);
    setCallMinimized(false);
  }, [
    clearCallTimeout,
    clearAutoAcceptTimeout,
    clearDisconnectTimeout,
    closePeer,
    setCallMinimized,
    stopStreams,
  ]);

  const sendSignal = useCallback((message: SignalMessage) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify(message));
        return true;
      } catch {
        return false;
      }
    }

    return false;
  }, []);

  if (!conferenceMeshRef.current) {
    conferenceMeshRef.current = new ConferenceMesh({
      getLocalStream: () => localStreamRef.current,
      getIceServers,
      isCurrentCall: (callId) =>
        callStateRef.current.callId === callId && callDirectionRef.current !== null,
      sendSignal: (message) => sendSignal(message),
      onStreamsChanged: setConferenceStreams,
      onPeerConnected: (participant) => {
        setParticipants((current) => current.some(({ id }) => id === participant.id)
          ? current
          : [...current, { ...participant, kind: "memo" }]);
      },
      onPeerLeft: (participantId) => {
        setParticipants((current) => current.filter(({ id }) => id !== participantId));
      },
    });
  }
  const conferenceMesh = conferenceMeshRef.current;

  const joinConferenceRoom = useCallback((callId: string) => {
    if (joinedRoomRef.current) return;
    if (sendSignal({ type: "room-join", callId, name: displayName })) {
      joinedRoomRef.current = true;
    }
  }, [displayName, sendSignal]);

  const requireSignal = useCallback(
    (message: SignalMessage) => {
      if (!sendSignal(message)) throw new SignalingUnavailableError();
    },
    [sendSignal],
  );

  const stopVoiceChat = useCallback(async () => {
    setVoiceChatController((previous) => ({
      ...previous,
      stopRequestSignal: previous.stopRequestSignal + 1,
    }));

    // The voice assistant owns the same microphone. Yield long enough for its
    // effect to stop the current tracks before requesting call media.
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, VOICE_RELEASE_DELAY_MS);
    });
  }, [setVoiceChatController]);

  const prepareCallMedia = useCallback(
    async (callId: string, epoch: number) => {
      await stopVoiceChat();
      assertCurrentCall(callId, epoch);

      mediaSessionEpochRef.current = epoch;
      await pauseBackgroundCamera();
      if (!isCurrentCall(callId, epoch)) {
        if (mediaSessionEpochRef.current === epoch) {
          mediaSessionEpochRef.current = null;
          resumeBackgroundCamera();
        }
        throw new StaleCallError();
      }
    },
    [assertCurrentCall, isCurrentCall, stopVoiceChat],
  );

  const ensureLocalStream = useCallback(
    async (callId: string, epoch: number) => {
      assertCurrentCall(callId, epoch);

      const existingStream = localStreamRef.current;
      if (
        existingStream &&
        existingStream.getTracks().some((track) => track.readyState === "live")
      ) {
        return existingStream;
      }

      if (existingStream) {
        existingStream.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        setLocalStream(null);
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Media devices are unavailable");
      }

      let request = localStreamRequestRef.current;
      if (!request) {
        request = {
          promise: getCameraUserMedia({
            video: preferredCameraConstraints({
              facingMode: "user",
              width: { ideal: dataSaver ? 640 : 1280 },
              height: { ideal: dataSaver ? 360 : 720 },
              ...(dataSaver ? { frameRate: { ideal: 15 } } : {}),
            }),
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          }),
          ownerEpoch: epoch,
        };
        localStreamRequestRef.current = request;
      } else {
        // A new call may adopt an in-flight browser permission request. Older
        // waiters will see the changed owner and must not stop its result.
        request.ownerEpoch = epoch;
      }

      let stream: MediaStream;
      try {
        stream = await request.promise;
      } catch (error) {
        if (localStreamRequestRef.current === request) {
          localStreamRequestRef.current = null;
        }
        if (!isCurrentCall(callId, epoch) || request.ownerEpoch !== epoch) {
          throw new StaleCallError();
        }
        throw error;
      }

      if (localStreamRequestRef.current === request) {
        localStreamRequestRef.current = null;
      }

      if (!isCurrentCall(callId, epoch) || request.ownerEpoch !== epoch) {
        if (request.ownerEpoch === null) {
          stream.getTracks().forEach((track) => track.stop());
        }
        throw new StaleCallError();
      }

      try {
        cameraDirectorRef.current?.stop();
        cameraDirectorRef.current = createCameraDirector(stream, framing => {
          cameraFramingRef.current = framing;
          sendRemoteControlStatus();
        }, dataSaver);
        stream = cameraDirectorRef.current.stream;
      } catch {
        // Unsupported browsers retain their ordinary camera stream.
        cameraDirectorRef.current = null;
      }
      localStreamRef.current = stream;
      setLocalStream(stream);
      return stream;
    },
    [assertCurrentCall, isCurrentCall, sendRemoteControlStatus, dataSaver],
  );

  const scheduleCallTimeout = useCallback(
    (callId: string, epoch: number, delayMs: number, onTimeout: () => void) => {
      clearCallTimeout();
      callTimeoutRef.current = window.setTimeout(() => {
        callTimeoutRef.current = null;
        if (isCurrentCall(callId, epoch)) onTimeout();
      }, delayMs);
    },
    [clearCallTimeout, isCurrentCall],
  );

  const finishWithMessage = useCallback(
    (
      phase: "ended" | "error",
      message: string,
      callId: string,
      epoch: number,
    ) => {
      if (!isCurrentCall(callId, epoch)) return;
      const previous = callStateRef.current;
      cleanUpCall();
      setCallState({
        ...previous,
        phase,
        message,
      });
    },
    [cleanUpCall, isCurrentCall, setCallState],
  );

  const bindPhoneCall = useCallback(
    (phoneCall: TwilioCall, callId: string, epoch: number) => {
      phoneCall.on("accept", () => {
        if (!isCurrentCall(callId, epoch) || phoneCallRef.current !== phoneCall) return;
        clearCallTimeout();
        phoneCall.mute(callAudioSuppressedRef.current);
        setCallState((previous) => ({ ...previous, phase: "active", message: undefined }));
      });
      phoneCall.on("audio", (remoteAudio) => {
        if (!isCurrentCall(callId, epoch) || phoneCallRef.current !== phoneCall) return;
        remoteAudio.muted = callAudioSuppressedRef.current;
        phoneRemoteAudioRef.current = remoteAudio;
        remoteAudio.volume = phoneVolumeRef.current;
      });
      phoneCall.on("disconnect", () => {
        finishWithMessage("ended", "Der Telefonanruf wurde beendet.", callId, epoch);
      });
      phoneCall.on("cancel", () => {
        finishWithMessage("ended", "Der Telefonanruf wurde beendet.", callId, epoch);
      });
      phoneCall.on("reject", () => {
        finishWithMessage("ended", "Der Telefonanruf wurde abgelehnt.", callId, epoch);
      });
      phoneCall.on("error", (error) => {
        finishWithMessage("error", friendlyPhoneError(error), callId, epoch);
      });
    },
    [clearCallTimeout, finishWithMessage, isCurrentCall, setCallState],
  );

  const handleIncomingPhoneCall = useCallback(
    (phoneCall: TwilioCall) => {
      const current = callStateRef.current;
      if (current.phase !== "idle" && current.phase !== "ended" && current.phase !== "error") {
        phoneCall.reject();
        return;
      }

      const parameter = (name: string) =>
        phoneCall.customParameters.get(name) || phoneCall.parameters?.[name] || "";
      const callId = parameter("callId") || createCallId();
      const contactId = parameter("contactId") || `incoming-${callId}`;
      const knownContact = findCallContact(contactId, contactsRef.current);
      const contact: CallContact =
        knownContact || {
          id: contactId,
          kind: "phone",
          name: parameter("contactName") || "Telefonanruf",
        };

      cleanUpCall();
      const epoch = callEpochRef.current;
      callDirectionRef.current = "incoming";
      phoneCallRef.current = phoneCall;
      bindPhoneCall(phoneCall, callId, epoch);
      setCallState({ phase: "incoming", contact, callId, isMock: false });
    },
    [bindPhoneCall, cleanUpCall, setCallState],
  );

  const ensurePhoneDevice = useCallback(() => {
    if (!phoneSessionRef.current) {
      phoneSessionRef.current = new PhoneDeviceSession(fetchTwilioDeviceToken, async (token) => {
        const { Device: TwilioDevice } = await import("@twilio/voice-sdk");
        const device = new TwilioDevice(token, { closeProtection: false });
        // The overlay owns the ringtone; the SDK owns telephone audio.
        device.audio?.incoming(false);
        device.on("incoming", handleIncomingPhoneCall);
        device.on("error", (error) => console.error("Twilio Voice device error", error));
        return device;
      });
    }
    return phoneSessionRef.current.get();
  }, [handleIncomingPhoneCall]);

  const createPeer = useCallback(
    async (contact: CallContact, callId: string, epoch: number) => {
      assertCurrentCall(callId, epoch);
      if (acceptedCallIdRef.current !== callId) throw new StaleCallError();

      clearDisconnectTimeout();
      closePeer();
      const stream = await ensureLocalStream(callId, epoch);
      assertCurrentCall(callId, epoch);
      if (acceptedCallIdRef.current !== callId) throw new StaleCallError();

      const peer = new RTCPeerConnection({ iceServers: getIceServers() });
      peerRef.current = peer;

      stream.getTracks().forEach((track) => {
        peer.addTrack(track, stream);
        track.onended = () => {
          if (
            !isCurrentCall(callId, epoch) ||
            peerRef.current !== peer ||
            callStateRef.current.phase !== "active" ||
            stream
              .getTracks()
              .some((candidate) => candidate.readyState === "live")
          ) {
            return;
          }
          sendSignal({ type: "hangup", to: contact.id, callId });
          finishWithMessage(
            "error",
            "Kamera und Mikrofon sind nicht mehr verfügbar. Verbinde bitte die Geräte und versuche es erneut.",
            callId,
            epoch,
          );
        };
      });
      peer.ondatachannel = (event) => {
        if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
        attachRemoteControlChannel(event.channel);
      };
      // The caller creates the data channel before the offer so it is
      // negotiated together with the video call. Its peer can then send
      // control events over this same authenticated call session.
      if (callDirectionRef.current === "outgoing") {
        attachRemoteControlChannel(
          peer.createDataChannel(REMOTE_CONTROL_CHANNEL_LABEL, {
            ordered: true,
          }),
        );
      }

      const markActive = () => {
        if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
        clearCallTimeout();
        clearDisconnectTimeout();
        setCallState((previous) => ({
          ...previous,
          phase: "active",
          message: undefined,
          autoAcceptAt: undefined,
        }));
        joinConferenceRoom(callId);
      };

      peer.ontrack = (event) => {
        if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
        const nextRemoteStream =
          event.streams[0] || new MediaStream([event.track]);
        event.track.onended = () => {
          if (
            !isCurrentCall(callId, epoch) ||
            peerRef.current !== peer ||
            callStateRef.current.phase !== "active" ||
            nextRemoteStream
              .getTracks()
              .some((candidate) => candidate.readyState === "live")
          ) {
            return;
          }
          finishWithMessage(
            "error",
            "Die Audio- und Videoübertragung wurde unterbrochen.",
            callId,
            epoch,
          );
        };
        remoteStreamRef.current = nextRemoteStream;
        setRemoteStream(nextRemoteStream);
        // Some WebViews deliver media before connectionState becomes
        // "connected". Receiving a track is sufficient to leave the loading
        // screen and avoids a call that appears stuck despite working media.
        markActive();
      };

      peer.onicecandidate = (event) => {
        if (
          !event.candidate ||
          !isCurrentCall(callId, epoch) ||
          peerRef.current !== peer
        ) {
          return;
        }
        const sent = sendSignal({
          type: "ice",
          to: contact.id,
          callId,
          candidate: event.candidate.toJSON(),
        });
        if (!sent && callStateRef.current.phase !== "active") {
          finishWithMessage(
            "error",
            SIGNALING_UNAVAILABLE_MESSAGE,
            callId,
            epoch,
          );
        }
      };

      const handleConnectionStateChange = () => {
        if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;

        const isConnected =
          peer.connectionState === "connected" ||
          peer.iceConnectionState === "connected" ||
          peer.iceConnectionState === "completed";
        const isFailed =
          peer.connectionState === "failed" ||
          peer.iceConnectionState === "failed";
        const isDisconnected =
          peer.connectionState === "disconnected" ||
          peer.iceConnectionState === "disconnected";

        if (isConnected) {
          markActive();
          return;
        }

        if (isFailed) {
          sendSignal({ type: "hangup", to: contact.id, callId });
          finishWithMessage(
            "error",
            "Die Verbindung wurde unterbrochen. Versuche es bitte noch einmal.",
            callId,
            epoch,
          );
          return;
        }

        if (!isDisconnected) {
          clearDisconnectTimeout();
          return;
        }

        if (disconnectTimeoutRef.current !== null) return;
        disconnectTimeoutRef.current = window.setTimeout(() => {
          disconnectTimeoutRef.current = null;
          if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
          const stillDisconnected =
            peer.connectionState === "disconnected" ||
            peer.connectionState === "failed" ||
            peer.iceConnectionState === "disconnected" ||
            peer.iceConnectionState === "failed";
          if (!stillDisconnected) return;

          sendSignal({ type: "hangup", to: contact.id, callId });
          finishWithMessage(
            "error",
            "Die Verbindung wurde unterbrochen. Versuche es bitte noch einmal.",
            callId,
            epoch,
          );
        }, DISCONNECTED_TIMEOUT_MS);
      };

      peer.onconnectionstatechange = handleConnectionStateChange;
      peer.oniceconnectionstatechange = handleConnectionStateChange;

      return peer;
    },
    [
      assertCurrentCall,
      attachRemoteControlChannel,
      clearCallTimeout,
      clearDisconnectTimeout,
      closePeer,
      ensureLocalStream,
      finishWithMessage,
      isCurrentCall,
      joinConferenceRoom,
      sendSignal,
      setCallState,
    ],
  );

  const addQueuedIceCandidates = useCallback(
    async (peer: RTCPeerConnection, callId: string, epoch: number) => {
      if (peerRef.current !== peer || !peer.remoteDescription) return;

      const candidates = iceQueueRef.current.splice(0);
      for (const candidate of candidates) {
        assertCurrentCall(callId, epoch);
        try {
          await peer.addIceCandidate(candidate);
        } catch {
          // Ignore a stale candidate from a call that has already moved on.
        }
        assertCurrentCall(callId, epoch);
      }
    },
    [assertCurrentCall],
  );

  const handleSignal = useCallback(
    async (message: SignalMessage) => {
      if (message.type === "ready") return;

      const current = callStateRef.current;
      const sameCall =
        Boolean(message.callId) && message.callId === current.callId;

      if (current.callId?.startsWith("treff-") && current.callId === message.callId) {
        if (message.type === "error") {
          finishWithMessage("ended", "Das Treffen ist beendet oder noch nicht geöffnet.", current.callId, callEpochRef.current);
          return;
        }
        if (message.type === "room-participants") {
          clearCallTimeout();
          setCallState(previous => ({ ...previous, phase: "active" }));
        }
      }
      if (sameCall && message.type === "room-participants" && Array.isArray(message.participants)) {
        const roomParticipants = message.participants
          .filter((participant) => participant && typeof participant.id === "string" && typeof participant.name === "string")
          .map((participant) => callContactFromSignal(
            participant.id,
            participant.name,
            contactsRef.current,
          ));
        setParticipants((existing) => {
          const merged = new Map(existing.map((participant) => [participant.id, participant]));
          roomParticipants.forEach((participant) => merged.set(participant.id, participant));
          return [...merged.values()];
        });
        for (const participant of roomParticipants) {
          if (
            participant.id === localUserId ||
            participant.id === current.contact?.id ||
            conferenceMesh.has(participant.id)
          ) continue;
          try {
            await conferenceMesh.createOffer(participant, current.callId!);
          } catch {
            conferenceMesh.closePeer(participant.id);
          }
        }
        return;
      }

      if (sameCall && message.type === "participant-joined" && message.participant) {
        const participant = callContactFromSignal(
          message.participant.id,
          message.participant.name,
          contactsRef.current,
        );
        setParticipants((existing) => existing.some(({ id }) => id === participant.id)
          ? existing
          : [...existing, participant]);
        return;
      }

      if (sameCall && message.type === "participant-left" && message.participant?.id) {
        const participantId = message.participant.id;
        conferenceMesh.closePeer(participantId);
        const remaining = participants.filter(({ id }) => id !== participantId);
        setParticipants(remaining);
        if (participantId === current.contact?.id) {
          closePeer();
          remoteStreamRef.current = null;
          setRemoteStream(null);
          resetRemoteControl();
          const nextParticipant = remaining[0] || conferenceStreams.find(
            ({ id }) => id !== participantId,
          );
          if (nextParticipant || conferenceMesh.participantIds().length > 0) {
            if (nextParticipant) {
              setCallState((state) => ({
                ...state,
                contact: callContactFromSignal(
                  nextParticipant.id,
                  nextParticipant.name,
                  contactsRef.current,
                ),
              }));
            }
          } else if (current.phase === "active" && current.callId) {
            finishWithMessage(
              "ended",
              "Der Anruf wurde beendet.",
              current.callId,
              callEpochRef.current,
            );
          }
        }
        return;
      }

      if (message.type === "call") {
        if (!message.from || !message.callId || message.from === localUserId) {
          return;
        }

        if (
          current.phase !== "idle" &&
          current.phase !== "ended" &&
          current.phase !== "error"
        ) {
          sendSignal({
            type: "busy",
            to: message.from,
            callId: message.callId,
          });
          return;
        }

        cleanUpCall();
        const epoch = callEpochRef.current;
        const contact = callContactFromSignal(
          message.from,
          message.name,
          contactsRef.current,
        );
        const autoAcceptAt =
          autoAcceptVideoCalls && contact.kind === "memo"
            ? Date.now() + VIDEO_CALL_AUTO_ACCEPT_DELAY_MS
            : undefined;
        callDirectionRef.current = "incoming";
        acceptedCallIdRef.current = null;
        setCallState({
          phase: "incoming",
          contact,
          callId: message.callId,
          isMock: false,
          ...(autoAcceptAt ? { autoAcceptAt } : {}),
        });
        setParticipants([contact]);
        scheduleCallTimeout(
          message.callId,
          epoch,
          INCOMING_CALL_TIMEOUT_MS,
          () => {
            sendSignal({
              type: "reject",
              to: contact.id,
              callId: message.callId!,
            });
            finishWithMessage(
              "ended",
              "Der Anruf wurde nicht angenommen.",
              message.callId!,
              epoch,
            );
          },
        );
        if (autoAcceptAt) {
          clearAutoAcceptTimeout();
          const incomingCallId = message.callId;
          autoAcceptTimeoutRef.current = window.setTimeout(() => {
            autoAcceptTimeoutRef.current = null;
            const pendingCall = callStateRef.current;
            if (
              pendingCall.phase === "incoming" &&
              pendingCall.callId === incomingCallId &&
              pendingCall.contact?.kind === "memo"
            ) {
              void acceptCallRef.current();
            }
          }, VIDEO_CALL_AUTO_ACCEPT_DELAY_MS);
        }
        return;
      }

      const direction = callDirectionRef.current;
      const callId = current.callId;
      if (!sameCall || !callId || !message.from || !direction) return;

      if (
        message.type === "accept" &&
        current.phase === "active" &&
        pendingInvitesRef.current.has(message.from)
      ) {
        const participant = pendingInvitesRef.current.get(message.from)!;
        pendingInvitesRef.current.delete(message.from);
        setParticipants((existing) => existing.some(({ id }) => id === participant.id)
          ? existing
          : [...existing, participant]);
        try {
          await conferenceMesh.createOffer(participant, callId);
        } catch {
          conferenceMesh.closePeer(participant.id);
        }
        return;
      }

      if (
        (message.type === "reject" || message.type === "busy" || message.type === "unavailable") &&
        current.phase === "active" &&
        pendingInvitesRef.current.has(message.from)
      ) {
        pendingInvitesRef.current.delete(message.from);
        return;
      }

      if (
        message.type === "offer" &&
        message.sdp &&
        message.from !== current.contact?.id &&
        (current.phase === "connecting" || current.phase === "active")
      ) {
        const participant = participants.find(({ id }) => id === message.from) ||
          callContactFromSignal(message.from, message.name, contactsRef.current);
        try {
          await conferenceMesh.acceptOffer(participant, callId, message.sdp);
        } catch {
          conferenceMesh.closePeer(participant.id);
        }
        return;
      }

      if (message.type === "answer" && message.sdp && conferenceMesh.has(message.from)) {
        try {
          await conferenceMesh.acceptAnswer(message.from, message.sdp);
        } catch {
          conferenceMesh.closePeer(message.from);
        }
        return;
      }

      if (message.type === "ice" && message.candidate && conferenceMesh.has(message.from)) {
        await conferenceMesh.addIce(message.from, message.candidate);
        return;
      }

      if (message.type === "hangup" && conferenceMesh.has(message.from)) {
        conferenceMesh.closePeer(message.from);
        setParticipants((existing) => existing.filter(({ id }) => id !== message.from));
        return;
      }

      if (
        !current.contact ||
        message.from !== current.contact.id
      ) {
        return;
      }
      const epoch = callEpochRef.current;

      if (
        message.type === "accept" &&
        direction === "outgoing" &&
        current.phase === "outgoing" &&
        acceptedCallIdRef.current === null
      ) {
        acceptedCallIdRef.current = callId;
        setCallState((previous) => ({ ...previous, phase: "connecting" }));
        scheduleCallTimeout(callId, epoch, NEGOTIATION_TIMEOUT_MS, () => {
          sendSignal({ type: "hangup", to: current.contact!.id, callId });
          finishWithMessage(
            "error",
            "Die Verbindung konnte nicht hergestellt werden.",
            callId,
            epoch,
          );
        });

        try {
          const peer = await createPeer(current.contact, callId, epoch);
          assertCurrentCall(callId, epoch);
          const offer = await peer.createOffer();
          assertCurrentCall(callId, epoch);
          await peer.setLocalDescription(offer);
          assertCurrentCall(callId, epoch);
          requireSignal({
            type: "offer",
            to: current.contact.id,
            callId,
            sdp: peer.localDescription || offer,
          });
        } catch (error) {
          if (error instanceof StaleCallError) return;
          sendSignal({ type: "hangup", to: current.contact.id, callId });
          finishWithMessage("error", friendlyMediaError(error), callId, epoch);
        }
        return;
      }

      if (
        message.type === "offer" &&
        message.sdp &&
        direction === "incoming" &&
        current.phase === "connecting" &&
        acceptedCallIdRef.current === callId
      ) {
        try {
          const peer =
            peerRef.current ||
            (await createPeer(current.contact, callId, epoch));
          assertCurrentCall(callId, epoch);
          await peer.setRemoteDescription(message.sdp);
          assertCurrentCall(callId, epoch);
          await addQueuedIceCandidates(peer, callId, epoch);
          assertCurrentCall(callId, epoch);
          const answer = await peer.createAnswer();
          assertCurrentCall(callId, epoch);
          await peer.setLocalDescription(answer);
          assertCurrentCall(callId, epoch);
          requireSignal({
            type: "answer",
            to: current.contact.id,
            callId,
            sdp: peer.localDescription || answer,
          });
        } catch (error) {
          if (error instanceof StaleCallError) return;
          sendSignal({ type: "hangup", to: current.contact.id, callId });
          finishWithMessage("error", friendlyMediaError(error), callId, epoch);
        }
        return;
      }

      if (
        message.type === "answer" &&
        message.sdp &&
        direction === "outgoing" &&
        current.phase === "connecting" &&
        acceptedCallIdRef.current === callId &&
        peerRef.current
      ) {
        const peer = peerRef.current;
        try {
          await peer.setRemoteDescription(message.sdp);
          assertCurrentCall(callId, epoch);
          await addQueuedIceCandidates(peer, callId, epoch);
        } catch (error) {
          if (error instanceof StaleCallError) return;
          sendSignal({ type: "hangup", to: current.contact.id, callId });
          finishWithMessage(
            "error",
            "Die Verbindung konnte nicht hergestellt werden.",
            callId,
            epoch,
          );
        }
        return;
      }

      if (
        message.type === "ice" &&
        message.candidate &&
        acceptedCallIdRef.current === callId &&
        (current.phase === "connecting" || current.phase === "active")
      ) {
        const peer = peerRef.current;
        if (peer?.remoteDescription) {
          try {
            await peer.addIceCandidate(message.candidate);
            assertCurrentCall(callId, epoch);
          } catch {
            // Ignore a stale or duplicate ICE candidate.
          }
        } else {
          iceQueueRef.current.push(message.candidate);
        }
        return;
      }

      if (message.type === "reject" && direction === "outgoing") {
        finishWithMessage(
          "ended",
          `${current.contact.name} hat den Anruf abgelehnt.`,
          callId,
          epoch,
        );
      } else if (message.type === "busy" && direction === "outgoing") {
        finishWithMessage(
          "ended",
          `${current.contact.name} telefoniert gerade.`,
          callId,
          epoch,
        );
      } else if (message.type === "unavailable") {
        finishWithMessage(
          "ended",
          `${current.contact.name} ist gerade nicht erreichbar.`,
          callId,
          epoch,
        );
      } else if (message.type === "hangup") {
        const remaining = participants.filter(({ id }) => id !== current.contact!.id);
        if (remaining.length > 0 || conferenceMesh.participantIds().length > 0) {
          closePeer();
          remoteStreamRef.current = null;
          setRemoteStream(null);
          resetRemoteControl();
          setParticipants(remaining);
          if (remaining[0]) {
            setCallState((state) => ({ ...state, contact: remaining[0] }));
          }
        } else {
          finishWithMessage("ended", "Der Anruf wurde beendet.", callId, epoch);
        }
      }
    },
    [
      addQueuedIceCandidates,
      assertCurrentCall,
      autoAcceptVideoCalls,
      cleanUpCall,
      clearAutoAcceptTimeout,
      clearCallTimeout,
      closePeer,
      conferenceMesh,
      conferenceStreams,
      createPeer,
      finishWithMessage,
      localUserId,
      participants,
      requireSignal,
      resetRemoteControl,
      scheduleCallTimeout,
      sendSignal,
      setCallState,
    ],
  );

  useEffect(() => {
    signalHandlerRef.current = (message) => {
      void handleSignal(message);
    };
  }, [handleSignal]);

  useEffect(() => {
    if (!deviceSettings?.call?.twilioConfigured || !getDeviceCredential()) return;

    const reconnect = () => { void ensurePhoneDevice().catch(() => undefined); };
    reconnect();
    const session = phoneSessionRef.current;
    const timer = window.setInterval(reconnect, 15_000);
    window.addEventListener("online", reconnect);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", reconnect);
      if (phoneSessionRef.current === session) phoneSessionRef.current = null;
      session?.dispose();
    };
  }, [deviceSettings?.call?.twilioConfigured, ensurePhoneDevice]);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, 2500);
    };

    function connect() {
      if (disposed) return;

      let socket: WebSocket;
      try {
        const connection = getCompanionCallConnection();
        if (!connection || connection.userId !== localUserId) return;
        socket = new WebSocket(connection.signalingUrl);
      } catch {
        scheduleReconnect();
        return;
      }
      socketRef.current = socket;

      socket.onopen = () => {
        const companionConnection = getCompanionCallConnection();
        if (
          companionConnection?.userId === localUserId &&
          socket.readyState === WebSocket.OPEN
        ) {
          socket.send(
            JSON.stringify({
              type: "authenticate",
              deviceId: companionConnection.deviceId,
              deviceToken: companionConnection.deviceToken,
            }),
          );
        }
      };

      socket.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          signalHandlerRef.current(JSON.parse(event.data) as SignalMessage);
        } catch {
          // Ignore malformed signaling data.
        }
      };

      socket.onclose = () => {
        const wasCurrentSocket = socketRef.current === socket;
        if (wasCurrentSocket) socketRef.current = null;

        if (!disposed && wasCurrentSocket) {
          const current = callStateRef.current;
          const direction = callDirectionRef.current;
          const epoch = callEpochRef.current;
          if (
            direction &&
            !current.isMock &&
            current.callId &&
            (current.phase !== "active" || current.callId.startsWith("treff-"))
          ) {
            finishWithMessage(
              "error",
              SIGNALING_UNAVAILABLE_MESSAGE,
              current.callId,
              epoch,
            );
          }
        }
        scheduleReconnect();
      };

      socket.onerror = () => {
        socket.close();
      };
    }

    connect();

    return () => {
      disposed = true;
      const group = callStateRef.current.callId;
      if (group?.startsWith("treff-")) {
        finishWithMessage("ended", "Verbindung zum Treffen beendet.", group, callEpochRef.current);
      }
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [finishWithMessage, localUserId]);

  useEffect(() => {
    return () => cleanUpCall();
  }, [cleanUpCall]);

  const startCall = useCallback(
    async (contactId: string) => {
      const contact = findCallContact(contactId, contactsRef.current);
      if (!contact) return false;

      cleanUpCall();
      const callId = createCallId();
      const epoch = callEpochRef.current;
      callDirectionRef.current = "outgoing";
      acceptedCallIdRef.current = null;
      setCallState({
        phase: "outgoing",
        contact,
        callId,
        isMock: false,
      });
      setParticipants([contact]);

      if (contact.kind === "phone") {
        try {
          await prepareCallMedia(callId, epoch);
          const permit = await createOutboundPhonePermit(contact.id);
          if (!isCurrentCall(callId, epoch)) {
            void releaseOutboundPhonePermit(permit.callId).catch(() => undefined);
            return false;
          }
          pendingPhonePermitRef.current = permit.callId;
          scheduleCallTimeout(callId, epoch, OUTGOING_CALL_TIMEOUT_MS, () => {
            finishWithMessage(
              "ended",
              `${contact.name} ist gerade nicht erreichbar.`,
              callId,
              epoch,
            );
          });
          const device = await ensurePhoneDevice();
          assertCurrentCall(callId, epoch);
          const phoneCall = await device.connect({ params: permit.params });
          if (!isCurrentCall(callId, epoch)) {
            phoneCall.disconnect();
            return false;
          }
          // Keep the permit until cleanup: connect() can return before Twilio
          // consumes it. Releasing an already consumed permit is a server no-op.
          phoneCallRef.current = phoneCall;
          bindPhoneCall(phoneCall, callId, epoch);
          return true;
        } catch (error) {
          if (error instanceof StaleCallError) return false;
          finishWithMessage("error", friendlyPhoneError(error), callId, epoch);
          return false;
        }
      }

      try {
        if (socketRef.current?.readyState !== WebSocket.OPEN) {
          throw new SignalingUnavailableError();
        }

        await prepareCallMedia(callId, epoch);
        await ensureLocalStream(callId, epoch);
        assertCurrentCall(callId, epoch);
        requireSignal({
          type: "call",
          to: contact.id,
          callId,
          name: displayName,
        });
        scheduleCallTimeout(callId, epoch, OUTGOING_CALL_TIMEOUT_MS, () => {
          sendSignal({ type: "hangup", to: contact.id, callId });
          finishWithMessage(
            "ended",
            `${contact.name} ist gerade nicht erreichbar.`,
            callId,
            epoch,
          );
        });
        return true;
      } catch (error) {
        if (error instanceof StaleCallError) return false;
        finishWithMessage("error", friendlyMediaError(error), callId, epoch);
        return false;
      }
    },
    [
      assertCurrentCall,
      bindPhoneCall,
      cleanUpCall,
      displayName,
      ensureLocalStream,
      ensurePhoneDevice,
      finishWithMessage,
      requireSignal,
      scheduleCallTimeout,
      sendSignal,
      setCallState,
      prepareCallMedia,
      isCurrentCall,
    ],
  );

  const joinProgramme = useCallback(async (id: string, title: string) => {
    if (callStateRef.current.phase !== "idle" || !/^[a-f0-9-]{36}$/.test(id)) return false;
    cleanUpCall();
    const callId = "treff-" + id;
    const epoch = callEpochRef.current;
    callDirectionRef.current = "outgoing";
    setCallState({ phase: "connecting", callId, contact: { id: callId, name: title, kind: "memo" }, isMock: false });
    try {
      if (socketRef.current?.readyState !== WebSocket.OPEN) throw new SignalingUnavailableError();
      await prepareCallMedia(callId, epoch);
      await ensureLocalStream(callId, epoch);
      assertCurrentCall(callId, epoch);
      if (!sendSignal({ type: "room-join", callId, name: displayName })) throw new SignalingUnavailableError();
      joinedRoomRef.current = true;
      scheduleCallTimeout(callId, epoch, 15000, () =>
        finishWithMessage("error", "Das Treffen ist gerade nicht erreichbar.", callId, epoch));
      return true;
    } catch (error) {
      if (!(error instanceof StaleCallError)) finishWithMessage("error", friendlyMediaError(error), callId, epoch);
      return false;
    }
  }, [assertCurrentCall, cleanUpCall, finishWithMessage, prepareCallMedia, ensureLocalStream, displayName, scheduleCallTimeout, sendSignal, setCallState]);

  const inviteParticipant = useCallback((contactId: string) => {
    const current = callStateRef.current;
    if (current.callId?.startsWith("treff-")) return false;
    const contact = findCallContact(contactId, contactsRef.current);
    if (
      !contact ||
      contact.kind !== "memo" ||
      current.phase !== "active" || current.isMock ||
      current.contact?.kind === "phone" ||
      !current.callId ||
      participants.length >= 7 ||
      contact.id === localUserId ||
      participants.some(({ id }) => id === contact.id) ||
      pendingInvitesRef.current.has(contact.id)
    ) return false;
    if (!sendSignal({
      type: "call",
      to: contact.id,
      callId: current.callId,
      name: displayName,
    })) return false;
    pendingInvitesRef.current.set(contact.id, contact);
    const invitedCallId = current.callId;
    window.setTimeout(() => {
      if (callStateRef.current.callId === invitedCallId) {
        pendingInvitesRef.current.delete(contact.id);
      }
    }, OUTGOING_CALL_TIMEOUT_MS);
    return true;
  }, [displayName, localUserId, participants, sendSignal]);

  const startMeeting = useCallback(async (ids: string[]) => {
    const guests = [...new Set(ids)];
    if (callStateRef.current.phase !== "idle" || !guests.length || guests.length > 7 ||
      !guests.every(id => findCallContact(id, contactsRef.current)?.kind === "memo")) return false;
    const starting = startCall(guests[0]);
    const callId = callStateRef.current.callId;
    if (callId) meetingRef.current = { callId, others: guests.slice(1) };
    return starting;
  }, [startCall]);

  useEffect(() => {
    const meeting = meetingRef.current;
    if (!meeting || callState.phase !== "active" || callState.callId !== meeting.callId) return;
    meetingRef.current = null;
    meeting.others.forEach(id => inviteParticipant(id));
  }, [callState, inviteParticipant]);

  const acceptCall = useCallback(async () => {
    const current = callStateRef.current;
    if (current.phase !== "incoming" || !current.contact || !current.callId) {
      return;
    }

    const callId = current.callId;
    const epoch = callEpochRef.current;
    if (callDirectionRef.current !== "incoming") return;
    clearAutoAcceptTimeout();

    if (current.contact.kind === "phone") {
      const phoneCall = phoneCallRef.current;
      if (!phoneCall) {
        finishWithMessage("error", "Der Telefonanruf ist nicht mehr verfügbar.", callId, epoch);
        return;
      }
      setCallState((previous) => ({
        ...previous,
        phase: "connecting",
        autoAcceptAt: undefined,
      }));
      try {
        await prepareCallMedia(callId, epoch);
        assertCurrentCall(callId, epoch);
        scheduleCallTimeout(callId, epoch, NEGOTIATION_TIMEOUT_MS, () => {
          finishWithMessage("error", "Die Telefonverbindung konnte nicht hergestellt werden. Bitte versuche es erneut.", callId, epoch);
        });
        phoneCall.accept();
      } catch (error) {
        if (error instanceof StaleCallError) return;
        phoneCall.reject();
        finishWithMessage("error", friendlyPhoneError(error), callId, epoch);
      }
      return;
    }

    if (!current.isMock && socketRef.current?.readyState !== WebSocket.OPEN) {
      finishWithMessage("error", SIGNALING_UNAVAILABLE_MESSAGE, callId, epoch);
      return;
    }

    acceptedCallIdRef.current = callId;
    setCallState((previous) => ({
      ...previous,
      phase: "connecting",
      autoAcceptAt: undefined,
    }));
    if (!current.isMock) {
      scheduleCallTimeout(callId, epoch, NEGOTIATION_TIMEOUT_MS, () => {
        sendSignal({ type: "hangup", to: current.contact!.id, callId });
        finishWithMessage(
          "error",
          "Die Verbindung konnte nicht hergestellt werden.",
          callId,
          epoch,
        );
      });
    }

    try {
      await prepareCallMedia(callId, epoch);
      if (current.isMock) {
        await ensureLocalStream(callId, epoch);
        assertCurrentCall(callId, epoch);
        clearCallTimeout();
        setCallState((previous) => ({ ...previous, phase: "active" }));
        return;
      }

      await createPeer(current.contact, callId, epoch);
      assertCurrentCall(callId, epoch);
      requireSignal({
        type: "accept",
        to: current.contact.id,
        callId,
      });
    } catch (error) {
      if (error instanceof StaleCallError) return;
      if (!current.isMock) {
        sendSignal({
          type: "reject",
          to: current.contact.id,
          callId,
        });
      }
      finishWithMessage("error", friendlyMediaError(error), callId, epoch);
    }
  }, [
    assertCurrentCall,
    clearAutoAcceptTimeout,
    clearCallTimeout,
    createPeer,
    ensureLocalStream,
    finishWithMessage,
    requireSignal,
    scheduleCallTimeout,
    sendSignal,
    setCallState,
    prepareCallMedia,
  ]);

  acceptCallRef.current = acceptCall;

  const declineCall = useCallback(() => {
    const current = callStateRef.current;
    if (current.phase === "incoming" && current.contact?.kind === "phone") {
      cleanUpCall();
      setCallState(IDLE_CALL);
      return;
    }
    if (
      current.phase === "incoming" &&
      callDirectionRef.current === "incoming" &&
      !current.isMock &&
      !current.callId?.startsWith("treff-") &&
      current.contact &&
      current.callId
    ) {
      sendSignal({
        type: "reject",
        to: current.contact.id,
        callId: current.callId,
      });
    }
    cleanUpCall();
    setCallState(IDLE_CALL);
  }, [cleanUpCall, sendSignal, setCallState]);

  const hangUp = useCallback(() => {
    const current = callStateRef.current;
    if (current.contact?.kind === "phone") {
      cleanUpCall();
      setCallState(IDLE_CALL);
      return;
    }
    if (
      callDirectionRef.current &&
      !current.isMock &&
      !current.callId?.startsWith("treff-") &&
      current.contact &&
      current.callId
    ) {
      sendSignal({
        type: "hangup",
        to: current.contact.id,
        callId: current.callId,
      });
    }
    cleanUpCall();
    setCallState(IDLE_CALL);
  }, [cleanUpCall, sendSignal, setCallState]);

  const dismissCall = useCallback(() => {
    cleanUpCall();
    setCallState(IDLE_CALL);
  }, [cleanUpCall, setCallState]);

  const minimizeCall = useCallback(() => {
    if (callStateRef.current.phase === "active") {
      setCallMinimized(true);
    }
  }, [setCallMinimized]);

  const restoreCall = useCallback(() => {
    setCallMinimized(false);
  }, [setCallMinimized]);

  const mockIncomingCall = useCallback(
    (contactId = "robert") => {
      const contact =
        findCallContact(contactId, contactsRef.current) ||
        findCallContact(contactId) ||
        findCallContact("robert");
      if (!contact) return;

      const current = callStateRef.current;
      if (
        current.phase !== "idle" &&
        current.phase !== "ended" &&
        current.phase !== "error"
      ) {
        return;
      }

      cleanUpCall();
      const callId = createCallId();
      callDirectionRef.current = "incoming";
      acceptedCallIdRef.current = null;
      setCallState({
        phase: "incoming",
        contact,
        callId,
        isMock: true,
      });
      setParticipants([contact]);
    },
    [cleanUpCall, setCallState],
  );

  const value = useMemo<VideoCallContextValue>(
    () => ({
      callState,
      contacts,
      contactsLoading,
      contactsError,
      refreshContacts,
      localStream,
      remoteStream,
      captionChannel,
      remoteStreams: [
        ...(remoteStream && callState.contact
          ? [{ id: callState.contact.id, name: callState.contact.name, stream: remoteStream }]
          : []),
        ...conferenceStreams.filter(
          ({ id }) => !remoteStream || id !== callState.contact?.id,
        ),
      ],
      participants,
      isScreenSharing,
      canReceiveRemoteControl,
      isRemoteControlEnabled,
      shareRequested,
      dismissShareRequest: () => setShareRequested(false),
      dismissPoint: () => setSharedPoint(null),
      sharedPoint,
      isCallMinimized,
      photoHuntMessage,
      musicMessage,
      wordGuessMessage,
      paintingMessage,
      paintingSession,
      sudokuMessage,
      sudokuSession,
      joinProgramme,
      startCall,
      startMeeting,
      inviteParticipant,
      acceptCall,
      declineCall,
      hangUp,
      dismissCall,
      minimizeCall,
      restoreCall,
      startScreenShare,
      stopScreenShare,
      setRemoteControlEnabled,
      sendPhotoHuntMessage,
      sendMusicMessage,
      sendWordGuessMessage,
      sendPaintingMessage,
      sendSudokuMessage,
      setPhoneAudioSuppressed,
      mockIncomingCall,
    }),
    [
      acceptCall,
      callState,
      conferenceStreams,
      contacts,
      contactsError,
      contactsLoading,
      canReceiveRemoteControl,
      declineCall,
      dismissCall,
      hangUp,
      isScreenSharing,
      isRemoteControlEnabled,
      shareRequested,
      sharedPoint,
      isCallMinimized,
      photoHuntMessage,
      musicMessage,
      wordGuessMessage,
      paintingMessage,
      paintingSession,
      sudokuMessage,
      sudokuSession,
      localStream,
      participants,
      minimizeCall,
      mockIncomingCall,
      remoteStream,
      captionChannel,
      refreshContacts,
      restoreCall,
      setRemoteControlEnabled,
      sendPhotoHuntMessage,
      sendMusicMessage,
      sendWordGuessMessage,
      sendPaintingMessage,
      sendSudokuMessage,
      setPhoneAudioSuppressed,
      startScreenShare,
      joinProgramme,
      startCall,
      startMeeting,
      inviteParticipant,
      stopScreenShare,
    ],
  );

  return (
    <VideoCallContext.Provider value={value}>
      <TelevisionSwitch calling={showOnTv} busy={callState.phase !== "idle"}>{children}</TelevisionSwitch>
    </VideoCallContext.Provider>
  );
}
