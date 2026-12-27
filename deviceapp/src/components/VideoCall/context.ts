import { createContext, useContext } from "react";
import type { CallContact } from "./contacts";
import type { ConferenceRemoteStream } from "./conferenceMesh";
import type { PhotoHuntMessage } from "../PhotoTreasureHunt/tasks";
import type { MusicSessionMessage } from "../MusicMaking/musicProtocol";
import type { WordGuessMessage } from "../WordGuess/wordGuessProtocol";
import type { PaintingSessionMessage, PaintingSessionState } from "../PaintingApp/paintingProtocol";
import type { SudokuSessionMessage, SudokuSessionState } from "../Sudoku/sudokuProtocol";

export type CallPhase =
  | "idle"
  | "incoming"
  | "outgoing"
  | "connecting"
  | "active"
  | "ended"
  | "error";

export type CallState = {
  phase: CallPhase;
  contact: CallContact | null;
  callId: string | null;
  isMock: boolean;
  message?: string;
  autoAcceptAt?: number;
};

export type VideoCallContextValue = {
  callState: CallState;
  contacts: readonly CallContact[];
  contactsLoading: boolean;
  contactsError: string | null;
  refreshContacts: () => Promise<void>;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  captionChannel: RTCDataChannel | null;
  remoteStreams: readonly ConferenceRemoteStream[];
  participants: readonly CallContact[];
  isScreenSharing: boolean;
  shareRequested: boolean;
  dismissShareRequest: () => void;
  sharedPoint: import("./pointing").SharedPoint | null;
  dismissPoint: () => void;
  canReceiveRemoteControl: boolean;
  isRemoteControlEnabled: boolean;
  isCallMinimized: boolean;
  photoHuntMessage: PhotoHuntMessage | null;
  musicMessage: MusicSessionMessage | null;
  wordGuessMessage: WordGuessMessage | null;
  paintingMessage: PaintingSessionMessage | null;
  paintingSession: PaintingSessionState;
  sudokuMessage: SudokuSessionMessage | null;
  sudokuSession: SudokuSessionState;
  startMeeting: (ids: string[]) => Promise<boolean>;
  joinProgramme: (id: string, title: string) => Promise<boolean>;
  startCall: (contactId: string) => Promise<boolean>;
  inviteParticipant: (contactId: string) => boolean;
  acceptCall: () => Promise<void>;
  declineCall: () => void;
  hangUp: () => void;
  dismissCall: () => void;
  minimizeCall: () => void;
  restoreCall: () => void;
  startScreenShare: () => Promise<boolean>;
  stopScreenShare: () => Promise<void>;
  setRemoteControlEnabled: (enabled: boolean) => void;
  sendPhotoHuntMessage: (message: PhotoHuntMessage) => boolean;
  sendMusicMessage: (message: MusicSessionMessage) => boolean;
  sendWordGuessMessage: (message: WordGuessMessage) => boolean;
  sendPaintingMessage: (message: PaintingSessionMessage) => boolean;
  sendSudokuMessage: (message: SudokuSessionMessage) => boolean;
  setPhoneAudioSuppressed: (suppressed: boolean) => void;
  mockIncomingCall: (contactId?: string) => void;
};

export const VideoCallContext = createContext<VideoCallContextValue | undefined>(
  undefined,
);

export function useVideoCall() {
  const context = useContext(VideoCallContext);
  if (!context) {
    throw new Error("useVideoCall must be used within a VideoCallProvider");
  }
  return context;
}
