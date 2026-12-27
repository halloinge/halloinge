import { Button } from "ui";
import React, { useEffect, useRef } from "react";
import { AppIcon } from "ui/AppIcon";
import { IconMusic, IconX } from "@tabler/icons-react";
import MusicInstrument from "./MusicInstrument";
import type { MusicSessionMessage } from "./musicProtocol";
import styles from "./styles.module.scss";

type LiveMusicSessionProps = {
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  audioOutputDeviceId: string;
  peerLabel: string;
  message: MusicSessionMessage | null;
  sendMessage: (message: MusicSessionMessage) => boolean;
  onClose: () => void;
};

export default function LiveMusicSession({
  remoteStream,
  localStream,
  audioOutputDeviceId,
  peerLabel,
  message,
  sendMessage,
  onClose,
}: LiveMusicSessionProps) {
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = remoteVideoRef.current as
      | (HTMLVideoElement & { setSinkId?: (id: string) => Promise<void> })
      | null;
    if (!video) return;
    video.srcObject = remoteStream;
    void video.play().catch(() => undefined);
    if (video.setSinkId && audioOutputDeviceId) {
      void video.setSinkId(audioOutputDeviceId).catch(() => undefined);
    }
  }, [audioOutputDeviceId, remoteStream]);

  useEffect(() => {
    if (!localVideoRef.current) return;
    localVideoRef.current.srcObject = localStream;
    void localVideoRef.current.play().catch(() => undefined);
  }, [localStream]);

  return (
    <main className={styles.liveSession}>
      <header className={styles.liveHeader}>
        <span className={styles.liveIcon} aria-hidden="true">
          <AppIcon icon={IconMusic} />
        </span>
        <div>
          <p>Gemeinsam mit {peerLabel}</p>
          <h1>Musizieren</h1>
        </div>
        <Button kind="secondary" type="button" onClick={onClose}>
          <AppIcon icon={IconX} />
          Schließen
        </Button>
      </header>

      <aside className={styles.videoBubble} aria-label="Laufender Videoanruf">
        {remoteStream ? (
          <video ref={remoteVideoRef} autoPlay playsInline />
        ) : (
          <span>Video wird verbunden …</span>
        )}
        {localStream ? (
          <video ref={localVideoRef} autoPlay muted playsInline />
        ) : null}
      </aside>

      <MusicInstrument
        remoteMessage={message}
        peerLabel={peerLabel}
        outputDeviceId={audioOutputDeviceId}
        onNote={(instrument, note) => {
          sendMessage({ type: "music-session.note", instrument, note });
        }}
      />
    </main>
  );
}

