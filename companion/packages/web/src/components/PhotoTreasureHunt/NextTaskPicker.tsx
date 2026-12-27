import React, { useRef } from "react";
import {
  PHOTO_HUNT_TASKS,
  photoHuntTask,
  type PhotoHuntTaskId,
} from "./tasks";
import styles from "./styles.module.scss";

type NextTaskPickerProps = {
  currentTaskId: PhotoHuntTaskId;
  selectedTaskId: PhotoHuntTaskId;
  onSelect: (taskId: PhotoHuntTaskId) => void;
};

export default function NextTaskPicker({
  currentTaskId,
  selectedTaskId,
  onSelect,
}: NextTaskPickerProps) {
  const touchStartX = useRef<number | null>(null);
  const lastWheelAt = useRef(0);
  const choices = PHOTO_HUNT_TASKS.filter(({ id }) => id !== currentTaskId);
  const selectedIndex = Math.max(
    0,
    choices.findIndex(({ id }) => id === selectedTaskId),
  );
  const task = choices[selectedIndex] || photoHuntTask(selectedTaskId);

  const move = (direction: -1 | 1) => {
    const nextIndex =
      (selectedIndex + direction + choices.length) % choices.length;
    onSelect(choices[nextIndex].id);
  };

  return (
    <section
      className={styles.nextTaskPicker}
      tabIndex={0}
      aria-label="Nächste Aufgabe vorauswählen. Wischen oder Pfeiltasten verwenden."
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
        if (start === null || end === undefined || Math.abs(end - start) < 45) {
          return;
        }
        move(end < start ? 1 : -1);
      }}
    >
      <div className={styles.nextTaskImageFrame}>
        <img src={task.image} alt={task.imageAlt} />
        <span>Als Nächstes</span>
      </div>
      <div className={styles.nextTaskCopy} aria-live="polite">
        <h2>{task.prompt}</h2>
        <p>Zum Ändern nach links oder rechts wischen.</p>
      </div>
    </section>
  );
}
