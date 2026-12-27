import WatchTogether from "./WatchTogether";
import FamilyPhotoView from "./FamilyPhotoView";
import { useCallCaptions } from "./useCallCaptions";
import { Actions } from "ui/Patterns";
import { CallButton } from "ui/CallButton";
import { DialogSurface } from "ui/Controls";
import { PageLoading } from "ui/Primitives";
import { sharedScreenPoint } from "./sharedScreenPoint";
import React, { useEffect, useId, useRef, useState } from "react";
import { AppIcon } from "ui/AppIcon";
import {
  IconAlertTriangle,
  IconBrush,
  IconDeviceDesktop,
  IconDots,
  IconHandFinger,
  IconMaximize,
  IconMinimize,
  IconMinus,
  IconMusic,
  IconPhoneEnd,
  IconPhoneX,
  IconRotateClockwise,
  IconSearch,
  IconTable,
  IconTypography,
  IconVideo,
  IconVolume,
  IconX,
} from "@tabler/icons-react";
import { useVideoCall } from "./VideoCallProvider";
import { useCallFullscreen } from "./useCallFullscreen";
import { paintingOperationId } from "components/Painting/paintingProtocol";
import { nextSudokuPuzzle } from "components/Sudoku/sudokuModel";
import { sudokuOperationId } from "components/Sudoku/sudokuProtocol";
import styles from "./styles.module.scss";

const LivePhotoTreasureHunt = React.lazy(() => import("components/PhotoTreasureHunt/LivePhotoTreasureHunt"));
const LiveMusicSession = React.lazy(() => import("components/MusicMaking/LiveMusicSession"));
const LiveWordGuessGame = React.lazy(() => import("components/WordGuess/LiveWordGuessGame"));
const LivePaintingSession = React.lazy(() => import("components/Painting/LivePaintingSession"));
const LiveSudokuSession = React.lazy(() => import("components/Sudoku/LiveSudokuSession"));

function ConferenceVideo({ stream, name }: { stream: MediaStream; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return (
    <figure className={styles.conferenceTile}>
      <video ref={ref} autoPlay muted playsInline />
      <figcaption>{name}</figcaption>
    </figure>
  );
}


export default function VideoCallOverlay() {
  const {
    cameraFraming,
    setCameraFraming,
    callState,
    localStream,
    remoteStream,
    remoteStreams,
    captionChannel,
    outgoingScreen,
    participants,
    remoteControlAvailable,
    pointing,
    remoteControlEnabled,
    isDeviceCallMinimized,
    isDeviceScreenSharing,
    isCallMinimized,
    photoHuntMessage,
    musicMessage,
    wordGuessMessage,
    paintingSession,
    sudokuSession,
    selectedAudioOutputDeviceId,
    startCall,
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
    sendMusicMessage,
    sendWordGuessMessage,
    sendPaintingMessage,
    sendSudokuMessage,
  } = useVideoCall();
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsId = useId();
  const toolsButtonRef = useRef<HTMLButtonElement>(null);
  const toolsDialogRef = useRef<HTMLDialogElement>(null);
  const toolsCloseRef = useRef<HTMLButtonElement>(null);
  const fullscreen = useCallFullscreen(callState.phase === "active" && !isCallMinimized);
  const [photoHuntOpen, setPhotoHuntOpen] = useState(false);
  const [musicSessionOpen, setMusicSessionOpen] = useState(false);
  const [wordGuessOpen, setWordGuessOpen] = useState(false);
  const [paintingSessionOpen, setPaintingSessionOpen] = useState(false);
  const [sudokuSessionOpen, setSudokuSessionOpen] = useState(false);
  const [ringtoneBlocked, setRingtoneBlocked] = useState(false);
  const [mediaPlaybackBlocked, setMediaPlaybackBlocked] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const acceptButtonRef = useRef<HTMLButtonElement>(null);
  const hangupButtonRef = useRef<HTMLButtonElement>(null);
  const dismissButtonRef = useRef<HTMLButtonElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const ringtoneRef = useRef<HTMLAudioElement | null>(null);

  const activityOpen = photoHuntOpen || musicSessionOpen || wordGuessOpen ||
    paintingSessionOpen || sudokuSessionOpen;

  const [watchOpen, setWatchOpen] = useState(false);
  const deviceId = callState.contact?.id.match(/^device\.([a-f0-9]{24})$/i)?.[1];
  const canWatch = !!deviceId && !!captionChannel && participants.length <= 1 &&
    callState.phase === "active" && !callState.callId?.startsWith("treff-") && !activityOpen &&
    !isDeviceScreenSharing && !isCallMinimized && outgoingScreen.status === "idle";
  useEffect(() => { if (!canWatch) setWatchOpen(false); }, [canWatch]);
  const watching = canWatch && watchOpen;
  const presenting = outgoingScreen.status !== "idle";
  const stopSharing = outgoingScreen.stop;
  useEffect(() => {
    if (activityOpen) stopSharing();
  }, [activityOpen, stopSharing]);
  const captions = useCallCaptions(
    callState.phase === "active" ? callState.callId : null, captionChannel, remoteStream,
  );
  const captionStatus = captions.enabled || captions.peerEnabled
    ? <span className={styles.captionStatus} role="status">Untertitel aktiv</span>
    : null;

  const closeTools = () => {
    toolsDialogRef.current?.close();
    setToolsOpen(false);
    toolsButtonRef.current?.focus();
  };

  useEffect(() => {
    const dialog = toolsDialogRef.current;
    if (toolsOpen && dialog && !dialog.open) {
      dialog.showModal();
      toolsCloseRef.current?.focus();
    }
  }, [toolsOpen]);

  useEffect(() => {
    if (activityOpen || isCallMinimized || callState.phase !== "active") setToolsOpen(false);
  }, [activityOpen, callState.phase, isCallMinimized]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!callState.callId || isCallMinimized) {
      if (dialog?.open) dialog.close();
      return;
    }
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // A route transition can detach the dialog between the ref read and
        // showModal(). The next render will retry if the call is still active.
      }
    }
  }, [
    callState.callId,
    isCallMinimized,
    musicSessionOpen,
    paintingSessionOpen,
    photoHuntOpen,
    sudokuSessionOpen,
    wordGuessOpen,
  ]);

  useEffect(() => {
    if (callState.phase !== "active") {
      setPhotoHuntOpen(false);
      setMusicSessionOpen(false);
      setWordGuessOpen(false);
      setPaintingSessionOpen(false);
      setSudokuSessionOpen(false);
    }
  }, [callState.phase]);

  useEffect(() => {
    if (photoHuntMessage?.type === "photo-hunt.start") setPhotoHuntOpen(true);
    else if (photoHuntMessage?.type === "photo-hunt.stop" || photoHuntMessage?.type === "photo-hunt.close") setPhotoHuntOpen(false);
  }, [photoHuntMessage]);

  useEffect(() => {
    if (musicMessage?.type === "music-session.start") {
      setMusicSessionOpen(true);
    } else if (musicMessage?.type === "music-session.stop") {
      setMusicSessionOpen(false);
    }
  }, [musicMessage]);

  useEffect(() => {
    if (wordGuessMessage?.type === "word-guess.start") {
      setWordGuessOpen(true);
    } else if (wordGuessMessage?.type === "word-guess.stop") {
      setWordGuessOpen(false);
    }
  }, [wordGuessMessage]);

  useEffect(() => {
    setPaintingSessionOpen(paintingSession.active);
  }, [paintingSession.active]);

  useEffect(() => {
    setSudokuSessionOpen(sudokuSession.active);
  }, [sudokuSession.active]);

  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    video.srcObject = localStream;
    void video.play().catch(() => {
      // The browser will retry from the next user interaction if autoplay is
      // restricted. The element remains attached to its MediaStream.
    });
  // The caller obtains media while the call is still outgoing. Its preview
  // element is rendered only once the call becomes active, so rerun when the
  // phase changes as well as when the stream changes.
  }, [localStream, callState.phase, isCallMinimized, activityOpen]);
  useEffect(() => {
    const video = remoteVideoRef.current;
    if (!video) return;
    video.srcObject = remoteStream;
    if (!remoteStream) {
      setMediaPlaybackBlocked(false);
      return;
    }
    void video.play().then(
      () => setMediaPlaybackBlocked(false),
      () => setMediaPlaybackBlocked(true),
    );
  }, [remoteStream, callState.phase, isCallMinimized, activityOpen]);

  useEffect(() => {
    const video = remoteVideoRef.current as (HTMLVideoElement & {
      setSinkId?: (sinkId: string) => Promise<void>;
    }) | null;
    if (!video?.setSinkId || !selectedAudioOutputDeviceId) return;
    void video.setSinkId(selectedAudioOutputDeviceId).catch(() => {
      // The browser or operating system may deny output-device switching.
      // In that case it keeps using the system default output.
    });
  }, [callState.phase, isCallMinimized, selectedAudioOutputDeviceId, activityOpen]);

  useEffect(() => {
    if (callState.phase !== "incoming") {
      setRingtoneBlocked(false);
      return;
    }

    const ringtone = new Audio("/notification.mp3");
    const sinkAudio = ringtone as HTMLAudioElement & {
      setSinkId?: (sinkId: string) => Promise<void>;
    };
    let disposed = false;
    ringtone.loop = true;
    ringtone.preload = "auto";
    ringtone.volume = 0.85;
    ringtoneRef.current = ringtone;

    const playRingtone = async () => {
      if (sinkAudio.setSinkId && selectedAudioOutputDeviceId) {
        try {
          await sinkAudio.setSinkId(selectedAudioOutputDeviceId);
        } catch {
          // Fall back to the system output when the selected speaker vanished
          // or output routing is unsupported.
        }
      }
      await ringtone.play();
    };

    void playRingtone().then(
      () => {
        if (!disposed) setRingtoneBlocked(false);
      },
      () => {
        // Incoming calls are not initiated by a local click, so autoplay can
        // be denied. Offer a visible user-gesture fallback in that case.
        if (!disposed) setRingtoneBlocked(true);
      },
    );

    return () => {
      disposed = true;
      if (ringtoneRef.current === ringtone) ringtoneRef.current = null;
      ringtone.pause();
      ringtone.currentTime = 0;
      setRingtoneBlocked(false);
    };
  }, [callState.callId, callState.phase, selectedAudioOutputDeviceId]);

  useEffect(() => {
    if (isCallMinimized) return;
    if (callState.phase === "incoming") {
      acceptButtonRef.current?.focus();
    } else if (callState.phase === "ended" || callState.phase === "error") {
      dismissButtonRef.current?.focus();
    } else if (callState.phase !== "idle") {
      hangupButtonRef.current?.focus();
    }
  }, [callState.phase, isCallMinimized, activityOpen]);

  const enableRingtone = () => {
    const ringtone = ringtoneRef.current;
    if (!ringtone) return;
    void ringtone.play().then(
      () => setRingtoneBlocked(false),
      () => setRingtoneBlocked(true),
    );
  };

  const resumeRemotePlayback = () => {
    const video = remoteVideoRef.current;
    if (!video) return;
    void video.play().then(
      () => setMediaPlaybackBlocked(false),
      () => setMediaPlaybackBlocked(true),
    );
  };

  if (callState.phase === "idle" || !callState.contact) return null;
  const group = callState.callId?.startsWith("treff-");
  const meetingVideo = group && (remoteStreams.length ? (
    <div className={styles.meetingGrid} data-count={remoteStreams.length} aria-label="Teilnehmende">
      {remoteStreams.map(({ id, name, stream }) => <ConferenceVideo key={id} name={name} stream={stream} />)}
    </div>
  ) : <div className={styles.meetingWaiting} role="status">Warten auf die anderen …</div>);
  const finished = callState.phase === "ended" || callState.phase === "error";
  const incoming = callState.phase === "incoming";
  const active = callState.phase === "active";
  const close = () => incoming ? declineCall() : finished ? dismissCall() : hangUp();
  const sharedScreenControlProps = remoteControlEnabled || pointing
    ? {
        onPointerUp: (event: React.PointerEvent<HTMLVideoElement>) => {
          event.preventDefault();
          const point = sharedScreenPoint(event.currentTarget, event.clientX, event.clientY);
          if (point) sendRemoteControlClick(point);
        },
        onWheel: (event: React.WheelEvent<HTMLVideoElement>) => {
          event.preventDefault();
          const point = sharedScreenPoint(
            event.currentTarget,
            event.clientX,
            event.clientY,
          );
          if (!point) return;
          if (!remoteControlEnabled) return;
          sendRemoteControlScroll({
            ...point,
            deltaX: event.deltaX / Math.max(event.currentTarget.clientWidth, 1),
            deltaY: event.deltaY / Math.max(event.currentTarget.clientHeight, 1),
          });
        },
    }
    : {};

  if (active && photoHuntOpen) {
    return (
      <DialogSurface
        ref={dialogRef}
        className={`${styles.overlay} ${styles.huntOverlay}`}
        onCancel={(event) => {
          event.preventDefault();
          sendPhotoHuntMessage({ type: "photo-hunt.stop" });
          setPhotoHuntOpen(false);
        }}
        aria-label="Foto-Schatzsuche im Videoanruf"
      >
        {captionStatus}
        <React.Suspense fallback={<PageLoading />}>
          <LivePhotoTreasureHunt
            remoteStream={remoteStream}
            localStream={localStream}
            audioOutputDeviceId={selectedAudioOutputDeviceId}
            message={photoHuntMessage}
            sendMessage={sendPhotoHuntMessage}
            onClose={() => setPhotoHuntOpen(false)}
          />
        </React.Suspense>
      </DialogSurface>
    );
  }

  if (active && musicSessionOpen) {
    const closeMusicSession = () => {
      sendMusicMessage({ type: "music-session.stop" });
      setMusicSessionOpen(false);
    };
    return (
      <DialogSurface
        ref={dialogRef}
        className={`${styles.overlay} ${styles.musicOverlay}`}
        onCancel={(event) => {
          event.preventDefault();
          closeMusicSession();
        }}
        aria-label="Gemeinsam musizieren im Videoanruf"
      >
        {captionStatus}
        <React.Suspense fallback={<PageLoading />}>
          <LiveMusicSession
            remoteStream={remoteStream}
            localStream={localStream}
            audioOutputDeviceId={selectedAudioOutputDeviceId}
            peerLabel={callState.contact.name}
            message={musicMessage}
            sendMessage={sendMusicMessage}
            onClose={closeMusicSession}
          />
        </React.Suspense>
      </DialogSurface>
    );
  }

  if (active && wordGuessOpen) {
    const closeWordGuess = () => {
      sendWordGuessMessage({ type: "word-guess.stop" });
      setWordGuessOpen(false);
    };
    return (
      <DialogSurface
        ref={dialogRef}
        className={`${styles.overlay} ${styles.wordGuessOverlay}`}
        onCancel={(event) => {
          event.preventDefault();
          closeWordGuess();
        }}
        aria-label="Gemeinsam Wortraten im Videoanruf"
      >
        {captionStatus}
        <React.Suspense fallback={<PageLoading />}>
          <LiveWordGuessGame
            remoteStream={remoteStream}
            localStream={localStream}
            audioOutputDeviceId={selectedAudioOutputDeviceId}
            peerLabel={callState.contact.name}
            message={wordGuessMessage}
            sendMessage={sendWordGuessMessage}
            onClose={closeWordGuess}
          />
        </React.Suspense>
      </DialogSurface>
    );
  }

  if (active && paintingSessionOpen && paintingSession.sessionId) {
    const paintingSessionId = paintingSession.sessionId;
    const closePaintingSession = () => {
      sendPaintingMessage({
        type: "painting-session.stop",
        sessionId: paintingSessionId,
      });
      setPaintingSessionOpen(false);
    };
    return (
      <DialogSurface
        ref={dialogRef}
        className={`${styles.overlay} ${styles.paintingOverlay}`}
        onCancel={(event) => {
          event.preventDefault();
          closePaintingSession();
        }}
        aria-label="Gemeinsam malen im Videoanruf"
      >
        {captionStatus}
        <React.Suspense fallback={<PageLoading />}>
          <LivePaintingSession
            remoteStream={remoteStream}
            localStream={localStream}
            audioOutputDeviceId={selectedAudioOutputDeviceId}
            peerLabel={callState.contact.name}
            session={paintingSession}
            sendMessage={sendPaintingMessage}
            onClose={closePaintingSession}
          />
        </React.Suspense>
      </DialogSurface>
    );
  }

  if (active && sudokuSessionOpen && sudokuSession.sessionId) {
    const sudokuSessionId = sudokuSession.sessionId;
    const closeSudokuSession = () => {
      sendSudokuMessage({
        type: "sudoku-session.stop",
        sessionId: sudokuSessionId,
      });
      setSudokuSessionOpen(false);
    };
    return (
      <DialogSurface
        ref={dialogRef}
        className={`${styles.overlay} ${styles.sudokuOverlay}`}
        onCancel={(event) => {
          event.preventDefault();
          closeSudokuSession();
        }}
        aria-label="Gemeinsam Sudoku im Videoanruf"
      >
        {captionStatus}
        <React.Suspense fallback={<PageLoading />}>
          <LiveSudokuSession
            remoteStream={remoteStream}
            localStream={localStream}
            audioOutputDeviceId={selectedAudioOutputDeviceId}
            peerLabel={callState.contact.name}
            session={sudokuSession}
            sendMessage={sendSudokuMessage}
            onClose={closeSudokuSession}
          />
        </React.Suspense>
      </DialogSurface>
    );
  }

  if (active && isCallMinimized) {
    return (
      <aside className={styles.minimizedCall} aria-label={`Minimierter Videoanruf mit ${callState.contact.name}`}>
        <div className={styles.minimizedVideoStage}>
        {captionStatus}
        {group ? meetingVideo : remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline className={styles.minimizedRemoteVideo} />
        ) : (
          <div className={styles.minimizedWaitingVideo}>Video wird verbunden …</div>
        )}
        {localStream ? <video ref={localVideoRef} autoPlay muted playsInline className={styles.minimizedLocalVideo} aria-label="Eigenes Kamerabild" /> : null}
        </div>
        <div className={styles.minimizedFooter}>
        <div className={styles.minimizedTitle}>{callState.contact.name}</div>
        <Actions className={styles.minimizedActions}>
          <CallButton type="button" iconOnly intent="toolbar" onClick={restoreCall} aria-label="Videoanruf wieder groß anzeigen" title="Vergrößern">
            <AppIcon icon={IconMaximize} />
          </CallButton>
          <CallButton type="button" iconOnly intent="end" onClick={hangUp} aria-label="Auflegen" title="Auflegen">
            <AppIcon icon={IconPhoneEnd} />
          </CallButton>
        </Actions>
        </div>
      </aside>
    );
  }

  return (
    <DialogSurface
      ref={dialogRef}
      className={`${styles.overlay} ${fullscreen.expanded ? styles.fullscreenOverlay : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        if (toolsOpen) closeTools();
        else if (watching) setWatchOpen(false);
        else if (fullscreen.expanded) fullscreen.exit();
        else if (active) minimizeCall();
        else close();
      }}
      aria-label="Videoanruf"
    >
      {active ? (
        <div className={styles.callLayout}>
        <div className={styles.videoStage} data-watch={watching ? "" : undefined}>
          {group ? meetingVideo : remoteStream ? <video ref={remoteVideoRef} autoPlay playsInline className={`${styles.remoteVideo} ${remoteControlEnabled || pointing ? styles.remoteControllable : ""}`} {...sharedScreenControlProps} /> : <div className={styles.waitingVideo}>Video wird verbunden …</div>}
          {!group && remoteStreams.some(({ id }) => !remoteStream || id !== callState.contact?.id) ? (
            <div className={styles.conferenceStrip} aria-label="Weitere Gesprächsteilnehmer">
              {remoteStreams
                .filter(({ id }) => !remoteStream || id !== callState.contact?.id)
                .map(({ id, name, stream }) => (
                  <ConferenceVideo key={id} name={name} stream={stream} />
                ))}
            </div>
          ) : null}
          {localStream ? <video ref={localVideoRef} autoPlay muted playsInline className={styles.localVideo} aria-label="Eigenes Kamerabild" /> : null}
          {watching && deviceId && captionChannel && <WatchTogether key={callState.callId} deviceId={deviceId} channel={captionChannel} close={() => setWatchOpen(false)} />}
          {captionChannel && !watching && <FamilyPhotoView key={callState.callId} channel={captionChannel} />}
          {captions.peerEnabled && <span className={styles.captionStatus} role="status">{callState.contact.name} hat Untertitel eingeschaltet.</span>}
          {captions.enabled && (
            <div className={styles.captionLine} data-large={captions.large} data-contrast={captions.contrast}
              data-sentry-block="" aria-live="polite">
              {captions.text || "Untertitel aktiv · Warte auf Sprache …"}
            </div>
          )}
          {!watching && <div className={styles.callTitle}>
            {presenting && <span role="status">{outgoingScreen.status === "active" ? "Du teilst deinen Bildschirm mit " : "Bildschirmauswahl für "}</span>}
            {participants.length > 1 ? `${participants.length + 1} Teilnehmer` : callState.contact.name}
          </div>}
        </div>
        <div className={styles.callFooter}>
          {outgoingScreen.error && <p role="status">{outgoingScreen.error}</p>}
          <div className={styles.callControls} aria-label="Anruf steuern">
            {presenting && <CallButton type="button" intent="tool" onClick={outgoingScreen.stop}>Teilen beenden</CallButton>}
            <div className={styles.deviceCallControl}>
              <CallButton
                type="button"
                intent="tool"
                onClick={isDeviceCallMinimized ? restoreDeviceCall : minimizeDeviceCall}
                aria-pressed={isDeviceCallMinimized}
                title="Der Anruf läuft weiter, während das Gerät benutzt wird."
              >
                <AppIcon icon={isDeviceCallMinimized ? IconMaximize : IconMinus} />
                {isDeviceCallMinimized ? "Video am Gerät vergrößern" : "Video am Gerät minimieren"}
              </CallButton>
            </div>
            {captions.ready && <>
              <CallButton type="button" intent="tool" aria-pressed={captions.enabled} onClick={captions.toggle}>
                {captions.label}
              </CallButton>
              {captions.preparation === "confirm" && (
                <CallButton type="button" intent="tool" onClick={captions.cancel}>Abbrechen</CallButton>
              )}
              {captions.enabled && <>
                <CallButton type="button" intent="tool" aria-pressed={captions.large} onClick={captions.toggleLarge}>
                  {captions.large ? "Kleinere Schrift" : "Größere Schrift"}
                </CallButton>
                <CallButton type="button" intent="tool" aria-pressed={captions.contrast} onClick={captions.toggleContrast}>
                  {captions.contrast ? "Normaler Kontrast" : "Mehr Kontrast"}
                </CallButton>
              </>}
              {captions.notice && <span role="status">{captions.notice}</span>}
            </>}
            <CallButton ref={toolsButtonRef} type="button" intent="toolbar" onClick={() => toolsOpen ? closeTools() : setToolsOpen(true)} aria-expanded={toolsOpen} aria-controls={toolsOpen ? toolsId : undefined}>
              <AppIcon icon={IconDots} /> Aktivitäten & Tools
            </CallButton>
            <CallButton type="button" intent="toolbar" onClick={() => void fullscreen.toggle()} aria-label={fullscreen.expanded ? "Vollbild beenden" : "Videoanruf im Vollbild anzeigen"} title={fullscreen.expanded ? "Vollbild beenden" : "Vollbild"} aria-pressed={fullscreen.expanded}>
              <AppIcon icon={fullscreen.expanded ? IconMinimize : IconMaximize} />
              <span className={styles.optionalLabel}>{fullscreen.expanded ? "Verkleinern" : "Vollbild"}</span>
            </CallButton>
          <CallButton type="button" intent="toolbar" onClick={minimizeCall} aria-label="Video in der Companion App minimieren" title="Video in der Companion App minimieren">
            <AppIcon icon={IconMinus} /> <span className={styles.optionalLabel}>Hier minimieren</span>
          </CallButton>
          <CallButton ref={hangupButtonRef} type="button" intent="end" onClick={hangUp} aria-label="Auflegen" title="Auflegen">
            <AppIcon icon={IconPhoneEnd} /> <span className={styles.optionalLabel}>Auflegen</span>
          </CallButton>
          </div>
          {mediaPlaybackBlocked ? (
            <CallButton
              type="button"
              intent="playback" className={styles.playbackButton}
              onClick={resumeRemotePlayback}
            >
              <AppIcon icon={IconVolume} />
              Ton und Video starten
            </CallButton>
          ) : null}
          {isDeviceScreenSharing ? (
            <div className={`${styles.remoteControlHint} ${remoteControlEnabled ? styles.remoteControlHintActive : ""}`}>
              {remoteControlEnabled
                ? "Fernsteuerung aktiv – Tippen oder scrollen Sie im geteilten Bildschirm."
                : pointing ? "Tippe zum Markieren auf das Bild. Die Person am Gerät tippt selbst."
                : remoteControlAvailable
                  ? "Die Person am Gerät kann die Fernsteuerung freigeben."
                  : "Für Fernsteuerung muss auf dem Gerät dieser Browser-Tab geteilt werden."}
            </div>
          ) : null}
          {toolsOpen ? (
            <>
              <DialogSurface
                ref={toolsDialogRef}
                id={toolsId}
                className={styles.toolsPanel}
                aria-label="Aktivitäten & Tools"
                onCancel={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  closeTools();
                }}
                onClick={(event) => {
                  if (event.target !== event.currentTarget) return;
                  const rect = event.currentTarget.getBoundingClientRect();
                  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeTools();
                }}
              >
                <header className={styles.toolsHeader}>
                  <h2>Aktivitäten & Tools</h2>
                  <CallButton ref={toolsCloseRef} type="button" intent="close" onClick={closeTools} aria-label="Aktivitäten & Tools schließen">
                    <AppIcon icon={IconX} />
                  </CallButton>
                </header>
                {canWatch && <CallButton type="button" intent="tool" onClick={() => { setWatchOpen(!watching); closeTools(); }}>
                  {watching ? "Gemeinsame Ansicht beenden" : "Fotos, Videos und Übungen zeigen"}
                </CallButton>}
                <h3>Gemeinsam spielen</h3>
                <div className={styles.deviceControls}>
            <CallButton
              type="button"
              intent="tool"
              onClick={() => setPhotoHuntOpen(true)}
            >
              <AppIcon icon={IconSearch} />
              Foto-Schatzsuche
            </CallButton>
            <CallButton
              type="button"
              intent="tool"
              onClick={() => {
                setMusicSessionOpen(true);
                sendMusicMessage({ type: "music-session.start" });
              }}
            >
              <AppIcon icon={IconMusic} />
              Musizieren
            </CallButton>
            <CallButton
              type="button"
              intent="tool"
              onClick={() => setWordGuessOpen(true)}
            >
              <AppIcon icon={IconTypography} />
              Wortraten
            </CallButton>
            <CallButton
              type="button"
              intent="tool"
              onClick={() => {
                const sessionId = paintingOperationId();
                if (
                  sendPaintingMessage({
                    type: "painting-session.start",
                    sessionId,
                  })
                ) {
                  setPaintingSessionOpen(true);
                }
              }}
            >
              <AppIcon icon={IconBrush} />
              Malen
            </CallButton>
            <CallButton
              type="button"
              intent="tool"
              onClick={() => {
                const puzzle = nextSudokuPuzzle();
                const sessionId = sudokuOperationId();
                if (
                  sendSudokuMessage({
                    type: "sudoku-session.start",
                    sessionId,
                    puzzleId: puzzle.id,
                    puzzle: puzzle.puzzle,
                  })
                ) {
                  setSudokuSessionOpen(true);
                }
              }}
            >
              <AppIcon icon={IconTable} />
              Sudoku
            </CallButton>
                </div>
                <h3>Kameramann</h3>
                {cameraFraming ? <>
                  <p>Bild der Gerätekamera · {cameraFraming.zoom.toFixed(1)}× · {cameraFraming.mode === "person" ? "Person automatisch folgen" : "Fester Ausschnitt"}</p>
                  <div className={styles.deviceControls}>
                    {([ ["room", "Ganzer Raum", 1], ["group", "Sofagruppe", 1.4], ["person", "Person folgen", 2] ] as const).map(([mode, label, zoom]) =>
                      <CallButton key={mode} type="button" intent="tool" disabled={isDeviceScreenSharing} aria-pressed={cameraFraming.mode === mode} onClick={() => setCameraFraming({mode, zoom, x: 0.5, y: 0.5})}>{label}</CallButton>)}
                    {([ ["Links", -0.1, 0], ["Rechts", 0.1, 0], ["Oben", 0, -0.1], ["Unten", 0, 0.1] ] as const).map(([label, dx, dy]) =>
                      <CallButton key={label} type="button" intent="tool" disabled={isDeviceScreenSharing || cameraFraming.zoom <= 1} onClick={() => setCameraFraming({...cameraFraming, mode: "manual", x: Math.max(0, Math.min(1, cameraFraming.x + dx)), y: Math.max(0, Math.min(1, cameraFraming.y + dy))})}>{label}</CallButton>)}
                    {([-0.25, 0.25] as const).map(delta => <CallButton key={delta} type="button" intent="tool" disabled={isDeviceScreenSharing || (delta < 0 ? cameraFraming.zoom <= 1 : cameraFraming.zoom >= 3)} onClick={() => setCameraFraming({...cameraFraming, mode: "manual", zoom: Math.max(1, Math.min(3, cameraFraming.zoom + delta))})}>{delta > 0 ? "Vergrößern" : "Verkleinern"}</CallButton>)}
                  </div>
                  {isDeviceScreenSharing && <p>Bei Bildschirmfreigabe ist der Kameramann pausiert.</p>}
                </> : <p>Die verbundene Gerätekamera bietet keine Ausschnittsteuerung an.</p>}
                {outgoingScreen.ready && <>
                  <h3>Eigenen Bildschirm zeigen</h3>
                  {outgoingScreen.supported ? <>
                    <p>Der gewählte Bildschirm ersetzt dein Kamerabild. Benachrichtigungen können sichtbar sein.</p>
                    <CallButton type="button" intent="tool" onClick={() => {
                      if (presenting) outgoingScreen.stop();
                      else void outgoingScreen.start();
                      closeTools();
                    }}>{presenting ? "Teilen beenden" : "Meinen Bildschirm teilen"}</CallButton>
                  </> : <p>Dieser Browser unterstützt keine Bildschirmfreigabe.</p>}
                </>}
                <h3>Gerät steuern</h3>
                <div className={styles.deviceControls}>
            <CallButton
              type="button"
              intent="tool"
              disabled={presenting}
              onClick={isDeviceScreenSharing ? stopDeviceScreenShare : startDeviceScreenShare}
              aria-pressed={isDeviceScreenSharing}
            >
              <AppIcon icon={IconDeviceDesktop} />
              {isDeviceScreenSharing ? "Freigabe beenden" : "Bildschirmfreigabe anfragen"}
            </CallButton>
            <CallButton
              type="button"
              intent="tool"
              onClick={() => setDeviceRemoteControlEnabled(!remoteControlEnabled)}
              aria-pressed={remoteControlEnabled}
              disabled={!remoteControlEnabled}
              title={remoteControlAvailable ? undefined : "Teilen Sie zuerst den Browser-Tab des Geräts."}
            >
              <AppIcon icon={IconHandFinger} />
              {remoteControlEnabled ? "Fernsteuerung beenden" : "Nur am Gerät freigeben"}
            </CallButton>
                </div>
              </DialogSurface>
            </>
          ) : null}

        </div>
        </div>
      ) : (
        <section className={styles.card}>
          <p className={styles.eyebrow}>Videoanruf</p>
          <h2 role={callState.phase === "error" ? "alert" : undefined}>
            {finished
              ? callState.message || "Der Videoanruf wurde beendet."
              : incoming
                ? `${callState.contact.name} ruft an`
                : callState.phase === "connecting"
                  ? "Verbindung wird aufgebaut …"
                  : `${callState.contact.name} wird angerufen …`}
          </h2>
          {callState.phase === "error" ? (
            <p className={styles.errorHelp}>
              <AppIcon icon={IconAlertTriangle} />
              Prüfen Sie Kamera, Mikrofon und Internetverbindung.
            </p>
          ) : !finished && !incoming ? <p>Bitte warten Sie einen Moment.</p> : null}
          {incoming && ringtoneBlocked ? (
            <CallButton
              type="button"
              intent="playback" className={styles.ringtoneButton}
              onClick={enableRingtone}
            >
              <AppIcon icon={IconVolume} />
              Klingelton einschalten
            </CallButton>
          ) : null}
          {incoming ? (
            <Actions className={styles.actions}>
              <CallButton ref={acceptButtonRef} type="button" intent="accept" onClick={() => void acceptCall()}><AppIcon icon={IconVideo} /> Annehmen</CallButton>
              <CallButton type="button" intent="end" onClick={declineCall}><AppIcon icon={IconPhoneX} /> Ablehnen</CallButton>
            </Actions>
          ) : finished ? (
            <Actions className={styles.actions}>
              {callState.phase === "error" ? (
                <CallButton
                  type="button"
                  intent="retry"
                  onClick={() => void startCall(callState.contact!)}
                >
                  <AppIcon icon={IconRotateClockwise} /> Erneut versuchen
                </CallButton>
              ) : null}
              <CallButton ref={dismissButtonRef} type="button" intent="toolbar" onClick={dismissCall}>Schließen</CallButton>
            </Actions>
          ) : (
            <CallButton ref={hangupButtonRef} type="button" intent="end" onClick={hangUp} aria-label="Auflegen" title="Auflegen"><AppIcon icon={IconPhoneEnd} /> Auflegen</CallButton>
          )}
        </section>
      )}
    </DialogSurface>
  );
}
