import { useOutgoingScreen } from "./useOutgoingScreen";
import { companionSocketUrl } from "helpers/backendBaseUrl";
import { parseCameraFraming, type CameraFraming } from "./cameraFraming";
import React, {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocation } from "react-router-dom";
import { usersApi } from "ducks/usersApi";
import useAccount from "helpers/useAccount";
import {
  isPhotoHuntMessage,
  type PhotoHuntMessage,
} from "components/PhotoTreasureHunt/tasks";
import {
  isMusicSessionMessage,
  type MusicSessionMessage,
} from "components/MusicMaking/musicProtocol";
import {
  isWordGuessMessage,
  type WordGuessMessage,
} from "components/WordGuess/wordGuessProtocol";
import {
  EMPTY_PAINTING_SESSION,
  isPaintingSessionMessage,
  reducePaintingSession,
  type PaintingSessionMessage,
  type PaintingSessionState,
} from "components/Painting/paintingProtocol";
import {
  EMPTY_SUDOKU_SESSION,
  isSudokuSessionMessage,
  reduceSudokuSession,
  type SudokuSessionMessage,
  type SudokuSessionState,
} from "components/Sudoku/sudokuProtocol";
import {
  ConferenceMesh,
  type ConferenceParticipant,
  type ConferenceRemoteStream,
} from "./conferenceMesh";

export type CallContact = { id: string; name: string };
export type CallMediaDevice = {
  id: string;
  kind: MediaDeviceKind;
  label: string;
};
export type CallPhase = "idle" | "incoming" | "outgoing" | "connecting" | "active" | "ended" | "error";
export type CallState = {
  phase: CallPhase;
  contact: CallContact | null;
  callId: string | null;
  message?: string;
};

type SignalType = "call" | "accept" | "reject" | "offer" | "answer" | "ice" | "hangup" | "busy" | "unavailable" | "room-participants" | "participant-joined" | "participant-left";
type SignalMessage = {
  type: SignalType | "ready" | "room-join" | "room-leave" | "error";
  from?: string;
  to?: string;
  callId?: string;
  name?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  participant?: ConferenceParticipant;
  participants?: ConferenceParticipant[];
  code?: string;
};

const REMOTE_CONTROL_CHANNEL_LABEL = "memo.remote-control.v1";

type VideoCallContextValue = {
  outgoingScreen: ReturnType<typeof useOutgoingScreen>;
  callState: CallState;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  captionChannel: RTCDataChannel | null;
  remoteStreams: readonly ConferenceRemoteStream[];
  participants: readonly CallContact[];
  cameraFraming: CameraFraming | null;
  setCameraFraming: (framing: CameraFraming) => void;
  remoteControlAvailable: boolean;
  pointing: boolean;
  remoteControlEnabled: boolean;
  isDeviceCallMinimized: boolean;
  isDeviceScreenSharing: boolean;
  isCallMinimized: boolean;
  isSignalingReady: boolean;
  photoHuntMessage: PhotoHuntMessage | null;
  musicMessage: MusicSessionMessage | null;
  wordGuessMessage: WordGuessMessage | null;
  paintingMessage: PaintingSessionMessage | null;
  paintingSession: PaintingSessionState;
  sudokuMessage: SudokuSessionMessage | null;
  sudokuSession: SudokuSessionState;
  mediaDevices: readonly CallMediaDevice[];
  mediaDevicesLoading: boolean;
  selectedVideoDeviceId: string;
  selectedAudioInputDeviceId: string;
  selectedAudioOutputDeviceId: string;
  setSelectedVideoDeviceId: (deviceId: string) => void;
  setSelectedAudioInputDeviceId: (deviceId: string) => void;
  setSelectedAudioOutputDeviceId: (deviceId: string) => void;
  refreshMediaDevices: () => Promise<void>;
  joinProgramme: (id: string, title: string) => Promise<boolean>;
  startCall: (contact: CallContact) => Promise<boolean>;
  inviteParticipant: (contact: CallContact) => boolean;
  acceptCall: () => Promise<void>;
  declineCall: () => void;
  hangUp: () => void;
  dismissCall: () => void;
  minimizeCall: () => void;
  restoreCall: () => void;
  minimizeDeviceCall: () => void;
  restoreDeviceCall: () => void;
  startDeviceScreenShare: () => void;
  stopDeviceScreenShare: () => void;
  setDeviceRemoteControlEnabled: (enabled: boolean) => void;
  sendRemoteControlClick: (position: { x: number; y: number }) => void;
  sendRemoteControlScroll: (position: {
    x: number;
    y: number;
    deltaX: number;
    deltaY: number;
  }) => void;
  sendPhotoHuntMessage: (message: PhotoHuntMessage) => boolean;
  sendMusicMessage: (message: MusicSessionMessage) => boolean;
  sendWordGuessMessage: (message: WordGuessMessage) => boolean;
  sendPaintingMessage: (message: PaintingSessionMessage) => boolean;
  sendSudokuMessage: (message: SudokuSessionMessage) => boolean;
};

const IDLE_CALL: CallState = { phase: "idle", contact: null, callId: null };
const OUTGOING_CALL_TIMEOUT_MS = 45_000;
const INCOMING_CALL_TIMEOUT_MS = 60_000;
const NEGOTIATION_TIMEOUT_MS = 30_000;
const DISCONNECTED_TIMEOUT_MS = 12_000;
const SIGNALING_ERROR = "Die Anruffunktion ist gerade nicht verbunden. Bitte versuchen Sie es gleich noch einmal.";
const MEDIA_PREFERENCES_KEY = "memo.videoCall.mediaPreferences.v1";
const VideoCallContext = createContext<VideoCallContextValue | undefined>(undefined);

type MediaPreferences = {
  videoDeviceId: string;
  audioInputDeviceId: string;
  audioOutputDeviceId: string;
};

type CallDirection = "incoming" | "outgoing";

class StaleCallError extends Error {
  constructor() {
    super("Call is no longer current");
    this.name = "StaleCallError";
  }
}

class SignalingUnavailableError extends Error {
  constructor() {
    super(SIGNALING_ERROR);
    this.name = "SignalingUnavailableError";
  }
}

function loadMediaPreferences(): MediaPreferences {
  try {
    const parsed = JSON.parse(localStorage.getItem(MEDIA_PREFERENCES_KEY) || "{}") as Partial<MediaPreferences>;
    return {
      videoDeviceId: typeof parsed.videoDeviceId === "string" ? parsed.videoDeviceId : "",
      audioInputDeviceId: typeof parsed.audioInputDeviceId === "string" ? parsed.audioInputDeviceId : "",
      audioOutputDeviceId: typeof parsed.audioOutputDeviceId === "string" ? parsed.audioOutputDeviceId : "",
    };
  } catch {
    return { videoDeviceId: "", audioInputDeviceId: "", audioOutputDeviceId: "" };
  }
}

function organizationFromPathname(pathname: string): string | null {
  const organization = pathname.split("/").filter(Boolean)[0]?.trim() || "";
  return /^[a-f\d]{24}$/i.test(organization) ? organization : null;
}

function createCallId() {
  return crypto.randomUUID?.() || `call-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function displayName(user: any): string {
  return `${user?.meta?.firstName || ""} ${user?.meta?.lastName || ""}`.trim() || user?.name || user?.email || "Begleit-App";
}

function iceServers(runtime?: string): RTCIceServer[] {
  const configured = String(runtime || import.meta.env.REACT_APP_WEBRTC_ICE_SERVERS || "").trim();
  if (configured) {
    try {
      const parsed = JSON.parse(configured) as RTCIceServer[];
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch {
      // Use the public STUN fallback below.
    }
  }
  return [{ urls: "stun:stun.l.google.com:19302" }];
}

function mediaErrorMessage(error: unknown): string {
  if (error instanceof SignalingUnavailableError) return SIGNALING_ERROR;
  if (error instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(error.name)) {
    return "Bitte erlauben Sie Kamera und Mikrofon für den Videoanruf.";
  }
  if (error instanceof DOMException && ["NotFoundError", "DevicesNotFoundError"].includes(error.name)) {
    return "Kamera oder Mikrofon wurde nicht gefunden.";
  }
  if (error instanceof DOMException && ["NotReadableError", "TrackStartError"].includes(error.name)) {
    return "Kamera oder Mikrofon wird gerade von einer anderen Anwendung benutzt.";
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return "Kamera oder Mikrofon konnte nicht gestartet werden. Bitte versuchen Sie es noch einmal.";
  }
  if (error instanceof DOMException && error.name === "OverconstrainedError") {
    return "Das ausgewählte Gerät ist nicht mehr verfügbar. Bitte wählen Sie eine andere Kamera oder ein anderes Mikrofon.";
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return "Dieser Browser unterstützt Videoanrufe nicht.";
  }
  return "Der Videoanruf konnte nicht gestartet werden.";
}

export function VideoCallProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const organization = organizationFromPathname(location.pathname);
  // This provider deliberately lives above the route switch so incoming calls
  // survive navigation. At that level it can render before the session provider has supplied
  // the API token, though. Waiting for that token prevents an unauthenticated
  // one-off /users/current request from leaving the provider without an ID and
  // therefore without a signaling socket.
  const { reduxToken, isAuthenticated, iceServers: publicIce } = useAccount();
  const iceRef = useRef(publicIce);
  useEffect(() => { iceRef.current = publicIce; }, [publicIce]);
  const canLoadCurrentUser = Boolean(organization && reduxToken && isAuthenticated);
  const currentUser = usersApi.useGetCurrentUserQuery(organization, {
    skip: !canLoadCurrentUser,
  });
  const localUserId = typeof currentUser.currentData?.id === "string" ? currentUser.currentData.id.toLowerCase() : "";
  const localName = displayName(currentUser.currentData);
  const [callState, setCallState] = useState<CallState>(IDLE_CALL);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [captionChannel, setCaptionChannel] = useState<RTCDataChannel | null>(null);
  const [conferenceStreams, setConferenceStreams] = useState<ConferenceRemoteStream[]>([]);
  const [participants, setParticipants] = useState<CallContact[]>([]);
  const [cameraFraming, setCameraFramingState] = useState<CameraFraming | null>(null);
  const [pointing, setPointing] = useState(false);
  const [remoteControlAvailable, setRemoteControlAvailable] = useState(false);
  const [remoteControlEnabled, setRemoteControlEnabled] = useState(false);
  const [isDeviceCallMinimized, setIsDeviceCallMinimized] = useState(false);
  const [isDeviceScreenSharing, setIsDeviceScreenSharing] = useState(false);
  const [isCallMinimized, setIsCallMinimized] = useState(false);
  const [isSignalingReady, setIsSignalingReady] = useState(false);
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
  const [mediaDevices, setMediaDevices] = useState<readonly CallMediaDevice[]>([]);
  const [mediaDevicesLoading, setMediaDevicesLoading] = useState(false);
  const [mediaPreferences, setMediaPreferences] = useState<MediaPreferences>(loadMediaPreferences);
  const stateRef = useRef(callState);
  const streamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const remoteControlChannelRef = useRef<RTCDataChannel | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const queuedIceRef = useRef<RTCIceCandidateInit[]>([]);
  const timeoutRef = useRef<number | null>(null);
  const disconnectTimeoutRef = useRef<number | null>(null);
  const callEpochRef = useRef(0);
  const callDirectionRef = useRef<CallDirection | null>(null);
  const acceptedCallIdRef = useRef<string | null>(null);
  const signalHandlerRef = useRef<(message: SignalMessage) => void>(() => undefined);
  const conferenceMeshRef = useRef<ConferenceMesh | null>(null);
  const conferenceAudioRef = useRef(new Map<string, HTMLAudioElement>());
  const joinedRoomRef = useRef(false);
  const pendingInvitesRef = useRef(new Map<string, CallContact>());

  const refreshMediaDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    setMediaDevicesLoading(true);
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const indexes = new Map<MediaDeviceKind, number>();
      const selectable = devices.flatMap((device) => {
        if (![
          "videoinput",
          "audioinput",
          "audiooutput",
        ].includes(device.kind)) {
          return [];
        }
        const index = (indexes.get(device.kind) || 0) + 1;
        indexes.set(device.kind, index);
        const typeName =
          device.kind === "videoinput"
            ? "Kamera"
            : device.kind === "audioinput"
              ? "Mikrofon"
              : "Lautsprecher";
        return [{
          id: device.deviceId,
          kind: device.kind,
          label: device.label || `${typeName} ${index}`,
        }];
      });
      setMediaDevices(selectable);
    } catch {
      // The settings remain usable with browser defaults when device discovery
      // is blocked until the user has granted media permission.
      setMediaDevices([]);
    } finally {
      setMediaDevicesLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMediaDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshMediaDevices);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refreshMediaDevices);
  }, [refreshMediaDevices]);

  useEffect(() => {
    localStorage.setItem(MEDIA_PREFERENCES_KEY, JSON.stringify(mediaPreferences));
  }, [mediaPreferences]);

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
      if (audio.srcObject !== stream) audio.srcObject = stream;
      const sinkAudio = audio as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
      if (sinkAudio.setSinkId && mediaPreferences.audioOutputDeviceId) {
        void sinkAudio.setSinkId(mediaPreferences.audioOutputDeviceId).catch(() => undefined);
      }
      void audio.play().catch(() => undefined);
    });
  }, [conferenceStreams, mediaPreferences.audioOutputDeviceId]);

  useEffect(() => () => {
    conferenceAudioRef.current.forEach((audio) => {
      audio.pause();
      audio.srcObject = null;
    });
    conferenceAudioRef.current.clear();
  }, []);

  const updateState = useCallback((next: CallState | ((current: CallState) => CallState)) => {
    const resolved = typeof next === "function" ? next(stateRef.current) : next;
    stateRef.current = resolved;
    setCallState(resolved);
  }, []);

  const clearTimeoutForCall = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const clearDisconnectTimeout = useCallback(() => {
    if (disconnectTimeoutRef.current !== null) {
      window.clearTimeout(disconnectTimeoutRef.current);
      disconnectTimeoutRef.current = null;
    }
  }, []);

  const isCurrentCall = useCallback((callId: string, epoch: number) => (
    callEpochRef.current === epoch &&
    stateRef.current.callId === callId &&
    callDirectionRef.current !== null
  ), []);

  const assertCurrentCall = useCallback((callId: string, epoch: number) => {
    if (!isCurrentCall(callId, epoch)) throw new StaleCallError();
  }, [isCurrentCall]);

  const clearRemoteControlState = useCallback(() => {
    setCameraFramingState(null);
    setPointing(false);
    setRemoteControlAvailable(false);
    setRemoteControlEnabled(false);
    setIsDeviceCallMinimized(false);
    setIsDeviceScreenSharing(false);
  }, []);

  const attachRemoteControlChannel = useCallback((channel: RTCDataChannel) => {
    if (channel.label !== REMOTE_CONTROL_CHANNEL_LABEL) return;

    const previous = remoteControlChannelRef.current;
    if (previous && previous !== channel) {
      previous.onmessage = null;
      previous.onclose = null;
      previous.close();
    }

    remoteControlChannelRef.current = channel;
    setCaptionChannel(channel);
    channel.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      try {
        const message = JSON.parse(event.data) as Record<string, unknown>;
        if (isPhotoHuntMessage(message)) {
          setPhotoHuntMessage(message);
          return;
        }
        if (isMusicSessionMessage(message)) {
          setMusicMessage(message);
          return;
        }
        if (isWordGuessMessage(message)) {
          setWordGuessMessage(message);
          return;
        }
        if (isPaintingSessionMessage(message)) {
          setPaintingMessage(message);
          setPaintingSession((current) =>
            reducePaintingSession(current, message),
          );
          return;
        }
        if (isSudokuSessionMessage(message)) {
          setSudokuMessage(message);
          setSudokuSession((current) => reduceSudokuSession(current, message));
          return;
        }
        if (message.type !== "remote-control.status") return;
        setCameraFramingState(parseCameraFraming(message.cameraFraming));
        setRemoteControlAvailable(message.available === true);
        setPointing(message.sharing === true && message.pointing === true && message.enabled === false);
        setRemoteControlEnabled(message.enabled === true);
        setIsDeviceCallMinimized(message.minimized === true);
        setIsDeviceScreenSharing(message.sharing === true);
      } catch {
        // Ignore an incompatible or closing peer.
      }
    };
    channel.onclose = () => {
      if (remoteControlChannelRef.current === channel) {
        remoteControlChannelRef.current = null;
        setCaptionChannel(null);
        clearRemoteControlState();
      }
    };
  }, [clearRemoteControlState]);

  const sendPhotoHuntMessage = useCallback((message: PhotoHuntMessage) => {
    const channel = remoteControlChannelRef.current;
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
    const channel = remoteControlChannelRef.current;
    if (channel?.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      if (message.type !== "music-session.note") setMusicMessage(message);
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendWordGuessMessage = useCallback((message: WordGuessMessage) => {
    const channel = remoteControlChannelRef.current;
    if (channel?.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      setWordGuessMessage(message);
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendPaintingMessage = useCallback((message: PaintingSessionMessage) => {
    const channel = remoteControlChannelRef.current;
    if (channel?.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      setPaintingMessage(message);
      setPaintingSession((current) =>
        reducePaintingSession(current, message),
      );
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendSudokuMessage = useCallback((message: SudokuSessionMessage) => {
    const channel = remoteControlChannelRef.current;
    if (channel?.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      setSudokuMessage(message);
      setSudokuSession((current) => reduceSudokuSession(current, message));
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendRemoteControlClick = useCallback((position: { x: number; y: number }) => {
    const channel = remoteControlChannelRef.current;
    if ((!remoteControlEnabled && !pointing) || channel?.readyState !== "open") return;
    try {
      channel.send(JSON.stringify({ type: pointing ? "remote-control.point" : "remote-control.click", ...position }));
    } catch {
      // The data channel can close between the readyState check and send().
    }
  }, [remoteControlEnabled, pointing]);

  const sendRemoteControlScroll = useCallback((position: {
    x: number;
    y: number;
    deltaX: number;
    deltaY: number;
  }) => {
    const channel = remoteControlChannelRef.current;
    if (!remoteControlEnabled || channel?.readyState !== "open") return;
    try {
      channel.send(JSON.stringify({ type: "remote-control.scroll", ...position }));
    } catch {
      // The data channel can close between the readyState check and send().
    }
  }, [remoteControlEnabled]);

  const sendDeviceControlCommand = useCallback((
    type:
      | "camera-framing.set"
      | "device-call.minimize"
      | "device-call.restore"
      | "device-screen-share.start"
      | "device-screen-share.stop"
      | "remote-control.set-enabled",
    payload: Record<string, unknown> = {},
  ) => {
    const channel = remoteControlChannelRef.current;
    if (channel?.readyState !== "open") return;
    try {
      channel.send(JSON.stringify({ type, ...payload }));
    } catch {
      // The call can close while a control command is being sent.
    }
  }, []);

  const setCameraFraming = useCallback((framing: CameraFraming) => {
    if (parseCameraFraming(framing)) sendDeviceControlCommand("camera-framing.set", { framing });
  }, [sendDeviceControlCommand]);

  const minimizeDeviceCall = useCallback(() => {
    sendDeviceControlCommand("device-call.minimize");
  }, [sendDeviceControlCommand]);

  const restoreDeviceCall = useCallback(() => {
    sendDeviceControlCommand("device-call.restore");
  }, [sendDeviceControlCommand]);

  const startDeviceScreenShare = useCallback(() => {
    sendDeviceControlCommand("device-screen-share.start");
  }, [sendDeviceControlCommand]);

  const stopDeviceScreenShare = useCallback(() => {
    sendDeviceControlCommand("device-screen-share.stop");
  }, [sendDeviceControlCommand]);

  const setDeviceRemoteControlEnabled = useCallback((enabled: boolean) => {
    sendDeviceControlCommand("remote-control.set-enabled", { enabled });
  }, [sendDeviceControlCommand]);

  const closeMedia = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    streamRef.current = null;
    setLocalStream(null);
    setRemoteStream((stream) => {
      stream?.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      return null;
    });
  }, []);

  const closePeer = useCallback(() => {
    const controlChannel = remoteControlChannelRef.current;
    remoteControlChannelRef.current = null;
    setCaptionChannel(null);
    if (controlChannel) {
      controlChannel.onmessage = null;
      controlChannel.onclose = null;
      controlChannel.close();
    }
    const peer = peerRef.current;
    peerRef.current = null;
    queuedIceRef.current = [];
    if (peer) {
      peer.ontrack = null;
      peer.ondatachannel = null;
      peer.onicecandidate = null;
      peer.onconnectionstatechange = null;
      peer.oniceconnectionstatechange = null;
      peer.close();
    }
  }, []);

  const cleanUpCall = useCallback(() => {
    const activeCallId = stateRef.current.callId;
    if (joinedRoomRef.current && activeCallId && socketRef.current?.readyState === WebSocket.OPEN) {
      try {
        socketRef.current.send(JSON.stringify({ type: "room-leave", callId: activeCallId }));
      } catch {
        // The signaling socket may close at the same time as the call.
      }
    }
    joinedRoomRef.current = false;
    pendingInvitesRef.current.clear();
    conferenceMeshRef.current?.closeAll();
    callEpochRef.current += 1;
    callDirectionRef.current = null;
    acceptedCallIdRef.current = null;
    clearTimeoutForCall();
    clearDisconnectTimeout();
    closePeer();
    closeMedia();
    clearRemoteControlState();
    setPhotoHuntMessage(null);
    setMusicMessage(null);
    setWordGuessMessage(null);
    setPaintingMessage(null);
    setPaintingSession(EMPTY_PAINTING_SESSION);
    setSudokuMessage(null);
    setSudokuSession(EMPTY_SUDOKU_SESSION);
    setConferenceStreams([]);
    setParticipants([]);
    setIsCallMinimized(false);
  }, [clearDisconnectTimeout, clearRemoteControlState, clearTimeoutForCall, closeMedia, closePeer]);

  const sendSignal = useCallback((message: SignalMessage) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }, []);

  if (!conferenceMeshRef.current) {
    conferenceMeshRef.current = new ConferenceMesh({
      getLocalStream: () => streamRef.current,
      getIceServers: () => iceServers(iceRef.current),
      isCurrentCall: (callId) => stateRef.current.callId === callId && callDirectionRef.current !== null,
      sendSignal: (message) => sendSignal(message),
      onStreamsChanged: setConferenceStreams,
      onPeerConnected: (participant) => {
        setParticipants((current) => current.some(({ id }) => id === participant.id)
          ? current
          : [...current, participant]);
      },
      onPeerLeft: (participantId) => {
        setParticipants((current) => current.filter(({ id }) => id !== participantId));
      },
    });
  }
  const conferenceMesh = conferenceMeshRef.current;

  const joinConferenceRoom = useCallback((callId: string) => {
    if (joinedRoomRef.current) return;
    if (sendSignal({ type: "room-join", callId, name: localName })) {
      joinedRoomRef.current = true;
    }
  }, [localName, sendSignal]);

  const scheduleCallTimeout = useCallback((
    callId: string,
    epoch: number,
    delayMs: number,
    onTimeout: () => void,
  ) => {
    clearTimeoutForCall();
    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      if (isCurrentCall(callId, epoch)) onTimeout();
    }, delayMs);
  }, [clearTimeoutForCall, isCurrentCall]);

  const finish = useCallback((
    phase: "ended" | "error",
    message: string,
    callId: string,
    epoch: number,
  ) => {
    if (!isCurrentCall(callId, epoch)) return;
    const previous = stateRef.current;
    cleanUpCall();
    updateState({ ...previous, phase, message });
  }, [cleanUpCall, isCurrentCall, updateState]);

  const localMedia = useCallback(async (callId: string, epoch: number) => {
    assertCurrentCall(callId, epoch);
    if (streamRef.current?.getTracks().some((track) => track.readyState === "live")) {
      return streamRef.current;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Media devices are unavailable");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: mediaPreferences.videoDeviceId
        ? { deviceId: { exact: mediaPreferences.videoDeviceId } }
        : { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: {
        ...(mediaPreferences.audioInputDeviceId
          ? { deviceId: { exact: mediaPreferences.audioInputDeviceId } }
          : {}),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (!isCurrentCall(callId, epoch)) {
      stream.getTracks().forEach((track) => track.stop());
      throw new StaleCallError();
    }
    streamRef.current = stream;
    setLocalStream(stream);
    void refreshMediaDevices();
    return stream;
  }, [assertCurrentCall, isCurrentCall, mediaPreferences.audioInputDeviceId, mediaPreferences.videoDeviceId, refreshMediaDevices]);

  const createPeer = useCallback(async (
    contact: CallContact,
    callId: string,
    epoch: number,
    createsRemoteControlChannel: boolean,
  ) => {
    assertCurrentCall(callId, epoch);
    const stream = await localMedia(callId, epoch);
    assertCurrentCall(callId, epoch);
    const peer = new RTCPeerConnection({ iceServers: iceServers(iceRef.current) });
    peerRef.current = peer;
    stream.getTracks().forEach((track) => {
      peer.addTrack(track, stream);
      track.onended = () => {
        if (
          !isCurrentCall(callId, epoch) ||
          peerRef.current !== peer ||
          stateRef.current.phase !== "active" ||
          stream.getTracks().some((candidate) => candidate.readyState === "live")
        ) return;
        sendSignal({ type: "hangup", to: contact.id, callId });
        finish(
          "error",
          "Kamera und Mikrofon sind nicht mehr verfügbar. Bitte verbinden Sie die Geräte und versuchen Sie es erneut.",
          callId,
          epoch,
        );
      };
    });
    peer.ondatachannel = (event) => {
      if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
      attachRemoteControlChannel(event.channel);
    };
    if (createsRemoteControlChannel) {
      attachRemoteControlChannel(
        peer.createDataChannel(REMOTE_CONTROL_CHANNEL_LABEL, { ordered: true }),
      );
    }
    const markActive = () => {
      if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
      clearTimeoutForCall();
      clearDisconnectTimeout();
      updateState((current) => ({ ...current, phase: "active", message: undefined }));
      joinConferenceRoom(callId);
    };
    peer.ontrack = (event) => {
      if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
      const nextRemoteStream = event.streams[0] || new MediaStream([event.track]);
      event.track.onended = () => {
        if (
          !isCurrentCall(callId, epoch) ||
          peerRef.current !== peer ||
          stateRef.current.phase !== "active" ||
          nextRemoteStream.getTracks().some((candidate) => candidate.readyState === "live")
        ) return;
        finish(
          "error",
          "Die Audio- und Videoübertragung wurde unterbrochen.",
          callId,
          epoch,
        );
      };
      setRemoteStream(nextRemoteStream);
      // A received track is already sufficient to display the video. Some
      // WebViews do not update RTCPeerConnection.connectionState to
      // "connected" even though ICE and media are both working.
      markActive();
    };
    peer.onicecandidate = (event) => {
      if (!event.candidate || !isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
      const sent = sendSignal({ type: "ice", to: contact.id, callId, candidate: event.candidate.toJSON() });
      if (!sent && stateRef.current.phase !== "active") {
        finish("error", SIGNALING_ERROR, callId, epoch);
      }
    };
    const updateConnectionState = () => {
      if (!isCurrentCall(callId, epoch) || peerRef.current !== peer) return;
      const isConnected =
        peer.connectionState === "connected" ||
        peer.iceConnectionState === "connected" ||
        peer.iceConnectionState === "completed";
      const isFailed =
        peer.connectionState === "failed" || peer.iceConnectionState === "failed";
      const isDisconnected =
        peer.connectionState === "disconnected" || peer.iceConnectionState === "disconnected";
      if (isConnected) {
        markActive();
      } else if (isFailed) {
        sendSignal({ type: "hangup", to: contact.id, callId });
        finish(
          "error",
          "Die Verbindung wurde unterbrochen. Bitte versuchen Sie es noch einmal.",
          callId,
          epoch,
        );
      } else if (!isDisconnected) {
        clearDisconnectTimeout();
      } else if (disconnectTimeoutRef.current === null) {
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
          finish(
            "error",
            "Die Verbindung wurde unterbrochen. Bitte versuchen Sie es noch einmal.",
            callId,
            epoch,
          );
        }, DISCONNECTED_TIMEOUT_MS);
      }
    };
    peer.onconnectionstatechange = updateConnectionState;
    peer.oniceconnectionstatechange = updateConnectionState;
    return peer;
  }, [assertCurrentCall, attachRemoteControlChannel, clearDisconnectTimeout, clearTimeoutForCall, finish, isCurrentCall, joinConferenceRoom, localMedia, sendSignal, updateState]);

  const flushIce = useCallback(async (peer: RTCPeerConnection, callId: string, epoch: number) => {
    const candidates = queuedIceRef.current.splice(0);
    for (const candidate of candidates) {
      assertCurrentCall(callId, epoch);
      try {
        await peer.addIceCandidate(candidate);
      } catch {
        // A stale candidate is harmless once a call has ended.
      }
      assertCurrentCall(callId, epoch);
    }
  }, [assertCurrentCall]);

  const handleSignal = useCallback(async (message: SignalMessage) => {
    const current = stateRef.current;
    if (message.type === "ready") {
      setIsSignalingReady(true);
      return;
    }
    const callId = current.callId;
    const sameConference = Boolean(callId && message.callId === callId);
    if (current.callId?.startsWith("treff-") && current.callId === message.callId) {
        if (message.type === "error") {
          finish("ended", "Das Treffen ist beendet oder noch nicht geöffnet.", current.callId, callEpochRef.current);
          return;
        }
        if (message.type === "room-participants") {
          clearTimeoutForCall();
          updateState(previous => ({ ...previous, phase: "active" }));
        }
      }
      if (sameConference && message.type === "room-participants" && Array.isArray(message.participants)) {
      const roomParticipants = message.participants.filter((participant) =>
        participant && typeof participant.id === "string" && typeof participant.name === "string");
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
          await conferenceMesh.createOffer(participant, callId!);
        } catch {
          conferenceMesh.closePeer(participant.id);
        }
      }
      return;
    }
    if (sameConference && message.type === "participant-joined" && message.participant) {
      const participant = message.participant;
      if (typeof participant.id === "string" && typeof participant.name === "string") {
        setParticipants((existing) => existing.some(({ id }) => id === participant.id)
          ? existing
          : [...existing, participant]);
      }
      return;
    }
    if (sameConference && message.type === "participant-left" && message.participant?.id) {
      const participantId = message.participant.id;
      conferenceMesh.closePeer(participantId);
      const remaining = participants.filter(({ id }) => id !== participantId);
      setParticipants(remaining);
      if (participantId === current.contact?.id) {
        closePeer();
        setRemoteStream(null);
        clearRemoteControlState();
        const nextParticipant = remaining[0] || conferenceStreams.find(
          ({ id }) => id !== participantId,
        );
        if (nextParticipant || conferenceMesh.participantIds().length > 0) {
          if (nextParticipant) {
            updateState((state) => ({
              ...state,
              contact: { id: nextParticipant.id, name: nextParticipant.name },
            }));
          }
        } else if (current.phase === "active") {
          finish("ended", "Der Anruf wurde beendet.", callId!, callEpochRef.current);
        }
      }
      return;
    }
    if (message.type === "call") {
      if (!message.from || !message.callId || message.from === localUserId) return;
      if (current.phase !== "idle" && current.phase !== "ended" && current.phase !== "error") {
        sendSignal({ type: "busy", to: message.from, callId: message.callId });
        return;
      }
      cleanUpCall();
      const epoch = callEpochRef.current;
      const contact = {
        id: message.from,
        name: message.name?.trim() || "Unbekannter Kontakt",
      };
      callDirectionRef.current = "incoming";
      acceptedCallIdRef.current = null;
      updateState({
        phase: "incoming",
        contact,
        callId: message.callId,
      });
      setParticipants([contact]);
      scheduleCallTimeout(
        message.callId,
        epoch,
        INCOMING_CALL_TIMEOUT_MS,
        () => {
          sendSignal({ type: "reject", to: contact.id, callId: message.callId! });
          finish(
            "ended",
            "Der Anruf wurde nicht angenommen.",
            message.callId!,
            epoch,
          );
        },
      );
      return;
    }
    if (!sameConference || !callId || !message.from) return;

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
      const participant = participants.find(({ id }) => id === message.from) || {
        id: message.from,
        name: message.name?.trim() || "Teilnehmer",
      };
      try {
        await conferenceMesh.acceptOffer(participant, callId, message.sdp);
      } catch {
        conferenceMesh.closePeer(participant.id);
      }
      return;
    }
    if (message.type === "answer" && message.sdp && conferenceMesh.has(message.from)) {
      try { await conferenceMesh.acceptAnswer(message.from, message.sdp); } catch { conferenceMesh.closePeer(message.from); }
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
    if (!current.callId || !current.contact || message.callId !== current.callId || message.from !== current.contact.id) return;
    const primaryCallId = current.callId;
    const contact = current.contact;
    const epoch = callEpochRef.current;
    const direction = callDirectionRef.current;
    if (!direction) return;

    if (
      message.type === "accept" &&
      direction === "outgoing" &&
      current.phase === "outgoing" &&
      acceptedCallIdRef.current === null
    ) {
      acceptedCallIdRef.current = callId;
      updateState((state) => ({ ...state, phase: "connecting" }));
      scheduleCallTimeout(callId, epoch, NEGOTIATION_TIMEOUT_MS, () => {
        sendSignal({ type: "hangup", to: contact.id, callId });
        finish(
          "error",
          "Die Verbindung konnte nicht hergestellt werden.",
          primaryCallId,
          epoch,
        );
      });
      try {
        const peer = await createPeer(contact, callId, epoch, true);
        assertCurrentCall(callId, epoch);
        const offer = await peer.createOffer();
        assertCurrentCall(callId, epoch);
        await peer.setLocalDescription(offer);
        assertCurrentCall(callId, epoch);
        if (!sendSignal({ type: "offer", to: contact.id, callId, sdp: peer.localDescription || offer })) {
          throw new SignalingUnavailableError();
        }
      } catch (error) {
        if (error instanceof StaleCallError) return;
        sendSignal({ type: "hangup", to: contact.id, callId });
        finish("error", mediaErrorMessage(error), callId, epoch);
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
        const peer = peerRef.current || await createPeer(contact, callId, epoch, false);
        assertCurrentCall(callId, epoch);
        await peer.setRemoteDescription(message.sdp);
        assertCurrentCall(callId, epoch);
        await flushIce(peer, callId, epoch);
        assertCurrentCall(callId, epoch);
        const answer = await peer.createAnswer();
        assertCurrentCall(callId, epoch);
        await peer.setLocalDescription(answer);
        assertCurrentCall(callId, epoch);
        if (!sendSignal({ type: "answer", to: contact.id, callId, sdp: peer.localDescription || answer })) {
          throw new SignalingUnavailableError();
        }
      } catch (error) {
        if (error instanceof StaleCallError) return;
        sendSignal({ type: "hangup", to: contact.id, callId });
        finish("error", mediaErrorMessage(error), callId, epoch);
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
        await flushIce(peer, callId, epoch);
      } catch (error) {
        if (error instanceof StaleCallError) return;
        sendSignal({ type: "hangup", to: contact.id, callId });
        finish(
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
      if (peerRef.current?.remoteDescription) {
        try {
          await peerRef.current.addIceCandidate(message.candidate);
          assertCurrentCall(callId, epoch);
        } catch {
          // Ignore duplicate ICE candidates.
        }
      } else {
        queuedIceRef.current.push(message.candidate);
      }
      return;
    }
    if (message.type === "reject" && direction === "outgoing") {
      finish("ended", `${contact.name} hat den Anruf abgelehnt.`, callId, epoch);
    } else if (message.type === "busy" && direction === "outgoing") {
      finish("ended", `${contact.name} telefoniert gerade.`, callId, epoch);
    } else if (message.type === "unavailable") {
      finish("ended", `${contact.name} ist gerade nicht erreichbar.`, callId, epoch);
    } else if (message.type === "hangup") {
      const remaining = participants.filter(({ id }) => id !== contact.id);
      if (remaining.length > 0 || conferenceMesh.participantIds().length > 0) {
        closePeer();
        setRemoteStream(null);
        clearRemoteControlState();
        setParticipants(remaining);
        if (remaining[0]) updateState((state) => ({ ...state, contact: remaining[0] }));
      } else {
        finish("ended", "Der Anruf wurde beendet.", callId, epoch);
      }
    }
  }, [assertCurrentCall, cleanUpCall, clearRemoteControlState, clearTimeoutForCall, closePeer, conferenceMesh, conferenceStreams, createPeer, finish, flushIce, localUserId, participants, scheduleCallTimeout, sendSignal, updateState]);

  useEffect(() => {
    signalHandlerRef.current = (message) => void handleSignal(message);
  }, [handleSignal]);

  useEffect(() => {
    if (!localUserId || !canLoadCurrentUser) return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, 2_500);
    };
    function connect() {
      if (disposed) return;
      let socket: WebSocket;
      try {
        socket = new WebSocket(companionSocketUrl("calls"));
      } catch {
        scheduleReconnect();
        return;
      }
      socketRef.current = socket;
      socket.onopen = () => {
        if (disposed || socketRef.current !== socket) return;
        socket.send(JSON.stringify({ type: "authenticate", token: reduxToken, organization }));
      };
      socket.onmessage = (event) => {
        if (typeof event.data !== "string") return;
        try {
          signalHandlerRef.current(JSON.parse(event.data) as SignalMessage);
        } catch {
          // Ignore malformed signaling payloads.
        }
      };
      socket.onclose = () => {
        const wasCurrentSocket = socketRef.current === socket;
        if (wasCurrentSocket) socketRef.current = null;
        if (wasCurrentSocket) setIsSignalingReady(false);
        if (!disposed && wasCurrentSocket) {
          const current = stateRef.current;
          const epoch = callEpochRef.current;
          if (
            callDirectionRef.current &&
            current.callId &&
            (current.phase !== "active" || current.callId.startsWith("treff-"))
          ) {
            finish("error", SIGNALING_ERROR, current.callId, epoch);
          }
        }
        scheduleReconnect();
      };
      socket.onerror = () => socket.close();
    }
    connect();
    return () => {
      disposed = true;
      const group = stateRef.current.callId;
      if (group?.startsWith("treff-")) {
        finish("ended", "Verbindung zum Treffen beendet.", group, callEpochRef.current);
      }
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      socketRef.current?.close();
      socketRef.current = null;
      setIsSignalingReady(false);
    };
  }, [finish, localUserId, canLoadCurrentUser, organization, reduxToken]);

  useEffect(() => () => cleanUpCall(), [cleanUpCall]);

  const startCall = useCallback(async (contact: CallContact) => {
    cleanUpCall();
    const callId = createCallId();
    const epoch = callEpochRef.current;
    callDirectionRef.current = "outgoing";
    acceptedCallIdRef.current = null;
    updateState({ phase: "outgoing", contact, callId });
    setParticipants([contact]);
    try {
      if (socketRef.current?.readyState !== WebSocket.OPEN) {
        throw new SignalingUnavailableError();
      }
      await localMedia(callId, epoch);
      assertCurrentCall(callId, epoch);
      if (!sendSignal({ type: "call", to: contact.id, callId, name: localName })) {
        throw new SignalingUnavailableError();
      }
      scheduleCallTimeout(callId, epoch, OUTGOING_CALL_TIMEOUT_MS, () => {
        sendSignal({ type: "hangup", to: contact.id, callId });
        finish(
          "ended",
          `${contact.name} ist gerade nicht erreichbar.`,
          callId,
          epoch,
        );
      });
      return true;
    } catch (error) {
      if (error instanceof StaleCallError) return false;
      sendSignal({ type: "hangup", to: contact.id, callId });
      finish("error", mediaErrorMessage(error), callId, epoch);
      return false;
    }
  }, [assertCurrentCall, cleanUpCall, finish, localMedia, localName, scheduleCallTimeout, sendSignal, updateState]);

  const joinProgramme = useCallback(async (id: string, title: string) => {
    if (stateRef.current.phase !== "idle" || !/^[a-f0-9-]{36}$/.test(id)) return false;
    cleanUpCall();
    const callId = "treff-" + id;
    const epoch = callEpochRef.current;
    callDirectionRef.current = "outgoing";
    updateState({ phase: "connecting", callId, contact: { id: callId, name: title } });
    try {
      if (socketRef.current?.readyState !== WebSocket.OPEN) throw new SignalingUnavailableError();
      await localMedia(callId, epoch);
      assertCurrentCall(callId, epoch);
      if (!sendSignal({ type: "room-join", callId, name: localName })) throw new SignalingUnavailableError();
      joinedRoomRef.current = true;
      scheduleCallTimeout(callId, epoch, 15000, () =>
        finish("error", "Das Treffen ist gerade nicht erreichbar.", callId, epoch));
      return true;
    } catch (error) {
      if (!(error instanceof StaleCallError)) finish("error", mediaErrorMessage(error), callId, epoch);
      return false;
    }
  }, [assertCurrentCall, cleanUpCall, finish, localMedia, localName, scheduleCallTimeout, sendSignal, updateState]);

  const inviteParticipant = useCallback((contact: CallContact) => {
    const current = stateRef.current;
    if (current.callId?.startsWith("treff-")) return false;
    if (
      current.phase !== "active" ||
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
      name: localName,
    })) return false;
    pendingInvitesRef.current.set(contact.id, contact);
    const invitedCallId = current.callId;
    window.setTimeout(() => {
      if (stateRef.current.callId === invitedCallId) {
        pendingInvitesRef.current.delete(contact.id);
      }
    }, OUTGOING_CALL_TIMEOUT_MS);
    return true;
  }, [localName, localUserId, participants, sendSignal]);

  const acceptCall = useCallback(async () => {
    const current = stateRef.current;
    if (current.phase !== "incoming" || !current.contact || !current.callId) return;
    const callId = current.callId;
    const epoch = callEpochRef.current;
    if (callDirectionRef.current !== "incoming") return;
    if (socketRef.current?.readyState !== WebSocket.OPEN) {
      finish("error", SIGNALING_ERROR, callId, epoch);
      return;
    }
    acceptedCallIdRef.current = callId;
    updateState((state) => ({ ...state, phase: "connecting" }));
    scheduleCallTimeout(callId, epoch, NEGOTIATION_TIMEOUT_MS, () => {
      sendSignal({ type: "hangup", to: current.contact!.id, callId });
      finish(
        "error",
        "Die Verbindung konnte nicht hergestellt werden.",
        callId,
        epoch,
      );
    });
    try {
      await createPeer(current.contact, callId, epoch, false);
      assertCurrentCall(callId, epoch);
      if (!sendSignal({ type: "accept", to: current.contact.id, callId })) {
        throw new SignalingUnavailableError();
      }
    } catch (error) {
      if (error instanceof StaleCallError) return;
      sendSignal({ type: "reject", to: current.contact.id, callId });
      finish("error", mediaErrorMessage(error), callId, epoch);
    }
  }, [assertCurrentCall, createPeer, finish, scheduleCallTimeout, sendSignal, updateState]);

  const declineCall = useCallback(() => {
    const current = stateRef.current;
    if (current.phase === "incoming" && current.contact && current.callId) {
      sendSignal({ type: "reject", to: current.contact.id, callId: current.callId });
    }
    cleanUpCall();
    updateState(IDLE_CALL);
  }, [cleanUpCall, sendSignal, updateState]);

  const hangUp = useCallback(() => {
    const current = stateRef.current;
    if (current.contact && current.callId && !current.callId.startsWith("treff-")) sendSignal({ type: "hangup", to: current.contact.id, callId: current.callId });
    cleanUpCall();
    updateState(IDLE_CALL);
  }, [cleanUpCall, sendSignal, updateState]);

  const dismissCall = useCallback(() => {
    cleanUpCall();
    updateState(IDLE_CALL);
  }, [cleanUpCall, updateState]);

  const minimizeCall = useCallback(() => {
    if (stateRef.current.phase === "active") {
      setIsCallMinimized(true);
    }
  }, []);

  const restoreCall = useCallback(() => {
    setIsCallMinimized(false);
  }, []);

  const outgoingScreen = useOutgoingScreen(peerRef,
    callState.phase === "active" && callState.contact?.id.startsWith("device.") &&
    !callState.callId?.startsWith("treff-") && participants.length <= 1 &&
    !isDeviceScreenSharing && !isCallMinimized ? captionChannel : null);
  const value = useMemo<VideoCallContextValue>(() => ({
    outgoingScreen,
    callState,
    localStream,
    remoteStream,
    captionChannel,
    remoteStreams: [
      ...(remoteStream && callState.contact
        ? [{ ...callState.contact, stream: remoteStream }]
        : []),
      ...conferenceStreams.filter(
        ({ id }) => !remoteStream || id !== callState.contact?.id,
      ),
    ],
    participants,
    cameraFraming,
    setCameraFraming,
    pointing,
    remoteControlAvailable,
    remoteControlEnabled,
    isDeviceCallMinimized,
    isDeviceScreenSharing,
    isCallMinimized,
    isSignalingReady,
    photoHuntMessage,
    wordGuessMessage,
    paintingMessage,
    paintingSession,
    sudokuMessage,
    sudokuSession,
    mediaDevices,
    mediaDevicesLoading,
    selectedVideoDeviceId: mediaPreferences.videoDeviceId,
    selectedAudioInputDeviceId: mediaPreferences.audioInputDeviceId,
    selectedAudioOutputDeviceId: mediaPreferences.audioOutputDeviceId,
    setSelectedVideoDeviceId: (deviceId) => setMediaPreferences((current) => ({ ...current, videoDeviceId: deviceId })),
    setSelectedAudioInputDeviceId: (deviceId) => setMediaPreferences((current) => ({ ...current, audioInputDeviceId: deviceId })),
    setSelectedAudioOutputDeviceId: (deviceId) => setMediaPreferences((current) => ({ ...current, audioOutputDeviceId: deviceId })),
    refreshMediaDevices,
    joinProgramme,
    startCall,
    inviteParticipant,
    acceptCall,
    declineCall,
    hangUp,
    dismissCall,
    minimizeCall,
    restoreCall,
    minimizeDeviceCall,
    restoreDeviceCall,
    startDeviceScreenShare,
    stopDeviceScreenShare,
    setDeviceRemoteControlEnabled,
    sendRemoteControlClick,
    sendRemoteControlScroll,
    sendPhotoHuntMessage,
    musicMessage,
    sendMusicMessage,
    sendWordGuessMessage,
    sendPaintingMessage,
    sendSudokuMessage,
  }), [outgoingScreen, captionChannel, cameraFraming, setCameraFraming, acceptCall, callState, conferenceStreams, declineCall, dismissCall, hangUp, inviteParticipant, isCallMinimized, isDeviceCallMinimized, isDeviceScreenSharing, isSignalingReady, localStream, mediaDevices, mediaDevicesLoading, mediaPreferences, minimizeCall, minimizeDeviceCall, participants, photoHuntMessage, musicMessage, wordGuessMessage, paintingMessage, paintingSession, sudokuMessage, sudokuSession, refreshMediaDevices, pointing, remoteControlAvailable, remoteControlEnabled, remoteStream, restoreCall, restoreDeviceCall, sendPhotoHuntMessage, sendMusicMessage, sendWordGuessMessage, sendPaintingMessage, sendSudokuMessage, sendRemoteControlClick, sendRemoteControlScroll, setDeviceRemoteControlEnabled, joinProgramme, startCall, startDeviceScreenShare, stopDeviceScreenShare]);

  return <VideoCallContext.Provider value={value}>{children}</VideoCallContext.Provider>;
}

export function useVideoCall() {
  const context = useContext(VideoCallContext);
  if (!context) throw new Error("useVideoCall must be used within a VideoCallProvider");
  return context;
}
