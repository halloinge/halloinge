import { Button } from "ui";
import React, { useRef, useState } from "react";
import {
  PHOTO_HUNT_TASKS,
  type PhotoHuntTask,
  type PhotoHuntTaskId,
} from "./tasks";
import styles from "./styles.module.scss";

type TaskPickerProps = {
  title: string;
  introduction: string;
  actionLabel: string;
  initialTaskId?: PhotoHuntTaskId;
  busy?: boolean;
  onChoose: (task: PhotoHuntTask) => void;
};

export default function TaskPicker({
  title,
  introduction,
  actionLabel,
  initialTaskId,
  busy = false,
  onChoose,
}: TaskPickerProps) {
  const initialIndex = Math.max(
    0,
    PHOTO_HUNT_TASKS.findIndex(({ id }) => id === initialTaskId),
  );
  const [index, setIndex] = useState(initialIndex);
  const touchStartX = useRef<number | null>(null);
  const lastWheelAt = useRef(0);
  const task = PHOTO_HUNT_TASKS[index];

  const move = (direction: -1 | 1) => {
    setIndex(
      (current) =>
        (current + direction + PHOTO_HUNT_TASKS.length) %
        PHOTO_HUNT_TASKS.length,
    );
  };

  return (
    <section
      className={styles.picker}
      tabIndex={0}
      aria-label="Aufgabe auswählen. Wischen oder Pfeiltasten verwenden."
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") move(-1);
        if (event.key === "ArrowRight") move(1);
      }}
      onWheel={(event) => {
        if (Math.abs(event.deltaX) < 24 && Math.abs(event.deltaY) < 24) return;
        const now = Date.now();
        if (now - lastWheelAt.current < 450) return;
        lastWheelAt.current = now;
        move(event.deltaX + event.deltaY > 0 ? 1 : -1);
      }}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        const end = event.changedTouches[0]?.clientX;
        if (start === null || end === undefined || Math.abs(end - start) < 45)
          return;
        move(end < start ? 1 : -1);
      }}
    >
      <div className={styles.pickerCopy}>
        <p className={styles.eyebrow}>Foto-Schatzsuche</p>
        <h1>{title}</h1>
        <p>{introduction}</p>
      </div>
      <div className={styles.taskCard} aria-live="polite">
        <img src={task.image} alt={task.imageAlt} />
        <div className={styles.taskCopy}>
          <span>
            Aufgabe {index + 1} von {PHOTO_HUNT_TASKS.length}
          </span>
          <h2>{task.prompt}</h2>
          <p>Zum Wechseln nach links oder rechts wischen.</p>
        </div>
      </div>
      <Button
        type="button"
        className={styles.primaryAction}
        onClick={() => onChoose(task)}
        disabled={busy}
      >
        {busy ? "Wird gesendet …" : actionLabel}
      </Button>
    </section>
  );
}

