import { useEffect, useState } from "react";
import { AccessibleButton, ContentNavigation, PatientScreen } from "@/components/DeviceUI";
import { useRegisterActiveAppControls } from "@/components/DeviceControl";
import styles from "./slideReader.module.scss";

export type Slide = { label: string; text?: string; image?: string };

export function SlideReader({ title, slides, onReturn, id = "photos", suspended }: { id?: string; suspended?: boolean; title: string; slides: Slide[]; onReturn: () => void }) {
  const [position, setPosition] = useState(0);
  const [paused, pause] = useState(false);
  const [speed, setSpeed] = useState(12);
  const index = Math.min(position, slides.length - 1);
  const slide = slides[index];
  useEffect(() => {
    if (suspended || paused || slides.length < 2) return;
    const timer = window.setTimeout(() => setPosition((index + 1) % slides.length), speed * 1000);
    return () => window.clearTimeout(timer);
  }, [index, suspended, paused, speed, slides.length]);
  const move = (offset: number) => { pause(true); setPosition(Math.max(0, Math.min(index + offset, slides.length - 1))); };
  const changeSpeed = () => setSpeed(speed === 12 ? 20 : speed === 20 ? 6 : 12);
  const step = (direction: number) => {
    move(direction);
    return { message: "Seite " + (Math.max(0, Math.min(index + direction, slides.length - 1)) + 1) };
  };
  useRegisterActiveAppControls({
    id, label: title, previous: () => step(-1), next: () => step(1),
    previous_page: () => step(-1), next_page: () => step(1),
    getNavigation: () => ({
      kind: "page", current: index + 1, total: slides.length, currentLabel: "Seite " + (index + 1),
      previousLabel: index ? "Vorherige Seite" : null, nextLabel: index < slides.length - 1 ? "Nächste Seite" : null,
      hasPrevious: index > 0, hasNext: index < slides.length - 1,
      pageCurrent: index + 1, pageTotal: slides.length, hasPreviousPage: index > 0, hasNextPage: index < slides.length - 1,
    }),
    back: () => { onReturn(); return { message: "Diashow beendet." }; },
    actions: slides.length > 1 ? [
      { id: "toggle_slides", description: paused ? "Diashow fortsetzen." : "Diashow pausieren.",
        execute: () => { pause(!paused); return { message: paused ? "Diashow läuft." : "Diashow pausiert." }; } },
      { id: "slide_speed", description: "Lesetempo wechseln zwischen 12, 20 und 6 Sekunden.",
        execute: () => { changeSpeed(); return { message: "Lesetempo geändert." }; } },
    ] : [],
    getState: () => ({ page: index + 1, total: slides.length, paused, speed }),
  }, !!slide && !suspended);
  if (!slide) return null;
  return <PatientScreen title={title} ariaLabel={title} onReturn={onReturn} returnAriaLabel="Diashow beenden"
    headerActions={slides.length > 1 && <div className={styles.actions}>
      <AccessibleButton role="enter" onClick={() => pause(value => !value)}>{paused ? "Fortsetzen" : "Pause"}</AccessibleButton>
      <AccessibleButton aria-label={"Lesetempo ändern, aktuell " + speed + " Sekunden"}
        onClick={changeSpeed}>{speed} Sek.</AccessibleButton>
    </div>}
    footer={<ContentNavigation ariaLabel={title} statusTitle={slide.label}
      status={<span>{index + 1} von {slides.length}</span>}
      onPrevious={() => move(-1)} onNext={() => move(1)}
      previousDisabled={index === 0} nextDisabled={index === slides.length - 1}
      previousAriaLabel="Vorherige Seite" nextAriaLabel="Nächste Seite" />}>
    <div className={styles.content}>
      {slide.image && <img alt={slide.label} src={slide.image} />}
      {slide.text && <p>{slide.text}</p>}
    </div>
  </PatientScreen>;
}
