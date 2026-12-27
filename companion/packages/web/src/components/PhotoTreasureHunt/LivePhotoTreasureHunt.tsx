import { Button } from "ui";
import React, { useEffect, useMemo, useRef, useState } from "react";
import NextTaskPicker from "./NextTaskPicker";
import TaskPicker from "./TaskPicker";
import {
  nextPhotoHuntTaskId,
  photoHuntTask,
  type PhotoHuntMessage,
  type PhotoHuntTask,
  type PhotoHuntTaskId,
} from "./tasks";
import styles from "./styles.module.scss";

type LivePhotoTreasureHuntProps = {
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  audioOutputDeviceId: string;
  message: PhotoHuntMessage | null;
  sendMessage: (message: PhotoHuntMessage) => boolean;
  onClose: () => void;
};

type LivePhase = "select" | "searching" | "found";

export default function LivePhotoTreasureHunt({
  remoteStream,
  localStream,
  audioOutputDeviceId,
  message,
  sendMessage,
  onClose,
}: LivePhotoTreasureHuntProps) {
  const [phase, setPhase] = useState<LivePhase>(message?.type === "photo-hunt.start" ? "searching" : "select");
  const [taskId, setTaskId] = useState<PhotoHuntTaskId | null>(message?.type === "photo-hunt.start" ? message.taskId : null);
  const [queuedTaskId, setQueuedTaskId] = useState<PhotoHuntTaskId | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const initialMessageRef = useRef(message);
  const handledTaskMessageRef = useRef<PhotoHuntMessage | null>(null);
  const handledCompleteMessageRef = useRef<PhotoHuntMessage | null>(null);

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
  }, [audioOutputDeviceId, remoteStream, phase]);

  useEffect(() => {
    if (!localVideoRef.current) return;
    localVideoRef.current.srcObject = localStream;
    void localVideoRef.current.play().catch(() => undefined);
  }, [localStream, phase]);

  useEffect(() => {
    if ((message?.type === "photo-hunt.stop" || message?.type === "photo-hunt.close") && message !== initialMessageRef.current) {
      onClose();
      return;
    }

    if ((message?.type === "photo-hunt.start" || message?.type === "photo-hunt.next") && handledTaskMessageRef.current !== message) {
      handledTaskMessageRef.current = message;
      setTaskId(message.taskId);
      setQueuedTaskId(nextPhotoHuntTaskId(message.taskId));
      setPhase("searching");
      return;
    }

    if (message?.type === "photo-hunt.found" && message.taskId === taskId) {
      setPhase("found");
      return;
    }

    if (
      message?.type !== "photo-hunt.complete" ||
      message.taskId !== taskId ||
      handledCompleteMessageRef.current === message
    ) {
      return;
    }

    handledCompleteMessageRef.current = message;
    const nextTaskId = queuedTaskId || nextPhotoHuntTaskId(message.taskId);
    if (!sendMessage({ type: "photo-hunt.next", taskId: nextTaskId })) return;

    setTaskId(nextTaskId);
    setQueuedTaskId(nextPhotoHuntTaskId(nextTaskId));
    setPhase("searching");
  }, [message, onClose, queuedTaskId, sendMessage, taskId]);

  const task = useMemo(
    () => (taskId ? photoHuntTask(taskId) : null),
    [taskId],
  );

  const choose = (nextTask: PhotoHuntTask) => {
    if (!sendMessage({ type: "photo-hunt.start", taskId: nextTask.id })) return;
    setTaskId(nextTask.id);
    setQueuedTaskId(nextPhotoHuntTaskId(nextTask.id));
    setPhase("searching");
  };

  const advance = () => {
    if (!taskId || !queuedTaskId) return;
    if (!sendMessage({ type: "photo-hunt.next", taskId: queuedTaskId })) return;
    setTaskId(queuedTaskId);
    setQueuedTaskId(nextPhotoHuntTaskId(queuedTaskId));
    setPhase("searching");
  };

  return (
    <main className={styles.liveGame}>
      <Button kind="secondary" type="button" className={styles.closeLiveButton} onClick={() => {
        sendMessage({ type: "photo-hunt.stop" });
        onClose();
      }}>Zurück zum Videoanruf</Button>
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

      {phase === "select" ? (
        <TaskPicker
          title="Was sollt ihr suchen?"
          introduction="Wische durch die Ideen und wähle eine Aufgabe für euch beide."
          actionLabel="Gemeinsam starten"
          onChoose={choose}
        />
      ) : (
        <section className={styles.liveStatus}>
          {task ? (
            <img src={task.image} alt="" className={styles.statusImage} />
          ) : null}
          <p className={styles.eyebrow}>
            {phase === "found" ? "Etwas wurde gefunden" : "Ihr sucht gemeinsam"}
          </p>
          <h1>{phase === "found" ? "Zeigt euch den Fund." : task?.prompt}</h1>
          <p>
            {phase === "found"
              ? "Schaut ihn euch in Ruhe an. Du entscheidest, wann es weitergeht."
              : "Bleib im Gespräch und hilf mit kleinen Ideen. Die nächste Aufgabe kannst du schon vormerken."}
          </p>
          {taskId && queuedTaskId ? (
            <NextTaskPicker
              currentTaskId={taskId}
              selectedTaskId={queuedTaskId}
              onSelect={setQueuedTaskId}
            />
          ) : null}
          <Button
            type="button"
            className={styles.primaryAction}
            onClick={advance}
          >
            Nächste Aufgabe
          </Button>
        </section>
      )}
    </main>
  );
}
