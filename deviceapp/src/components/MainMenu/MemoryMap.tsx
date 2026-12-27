import { useContext, useEffect, useRef, useState } from "react";
import { AccessibleButton, ContentNavigation, MediaTransportControls, ReturnButton, ScreenState } from "@/components/DeviceUI";
import { QuietHoursContext } from "@/lib/useQuietHours";
import { storyDetail, storyRequest, type Memory, type Story } from "./memoryStories";
import styles from "./memoryMap.module.scss";

function Place({ memory, onReturn }: { memory: Memory; onReturn: () => void }) {
  const [story, setStory] = useState<Story | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const quiet = useContext(QuietHoursContext);
  useEffect(() => {
    const controller = new AbortController();
    void storyRequest(controller.signal, memory.id).then(storyDetail).then(data => {
      if (!controller.signal.aborted) setStory(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [memory.id, attempt]);
  useEffect(() => {
    const player = audio.current;
    if (quiet) player?.pause();
    return () => player?.pause();
  }, [quiet, story]);
  const toggle = () => {
    setAudioFailed(false);
    if (!audio.current?.paused) audio.current?.pause();
    else void audio.current.play().catch(() => setAudioFailed(true));
  };
  const open = () => { setDetail(true); if (!quiet) toggle(); };
  return <>
    <ReturnButton ariaLabel={detail ? "Zurück zur Karte" : "Zurück zum Fotoalbum"} onReturn={() => {
      if (!detail) onReturn();
      else { audio.current?.pause(); setDetail(false); setAudioFailed(false); }
    }} />
    {!story ? <ScreenState kind={failed ? "error" : "loading"} title={failed ?
      "Die Erinnerung konnte nicht geladen werden." : "Die Karte wird geladen …"}
      action={failed && <AccessibleButton onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>Erneut versuchen</AccessibleButton>} /> :
      <div className={styles.place}>
        <audio ref={audio} src={story.voice} onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
        {detail ? <>
          <img className={styles.photo} alt={story.title} src={story.photo} />
          {audioFailed && <p role="alert">Ton nicht verfügbar. Bitte erneut abspielen.</p>}
          <MediaTransportControls ariaLabel="Erinnerung anhören" isPlaying={playing} onToggle={toggle} />
        </> : <>
          <AccessibleButton kind="hidden" className={styles.map} onClick={open} aria-label={story.title + " öffnen"}>
            <img src={story.map || "/memory-map.svg"} alt="" />
            <span className={styles.pin} style={{ left: story.x * 100 + "%", top: story.y * 100 + "%" }} />
          </AccessibleButton>
          <AccessibleButton onClick={open} intent="primary">{quiet ? "Foto ansehen" : "Foto ansehen und anhören"}</AccessibleButton>
        </>}
      </div>}
  </>;
}

export default function MemoryMap({ stories, onReturn }: { stories: Memory[]; onReturn: () => void }) {
  const [selected, setSelected] = useState(stories[0]?.id);
  const index = stories.findIndex(entry => entry.id === selected);
  const memory = stories[index];
  if (!memory) return <><ReturnButton onReturn={onReturn} ariaLabel="Zurück zum Fotoalbum" />
    <ScreenState kind="empty" title="Diese Erinnerung ist nicht mehr verfügbar." /></>;
  return <section className={styles.root} aria-label="Erinnerungen">
    <Place key={memory.id} memory={memory} onReturn={onReturn} />
    <ContentNavigation ariaLabel="Erinnerungen" statusTitle={memory.title}
      status={<>Erinnerung {index + 1} von {stories.length}</>}
      previousAriaLabel="Vorherige Erinnerung" nextAriaLabel="Nächste Erinnerung"
      previousDisabled={index === 0} nextDisabled={index === stories.length - 1}
      onPrevious={() => setSelected(stories[Math.max(0, index - 1)].id)}
      onNext={() => setSelected(stories[Math.min(stories.length - 1, index + 1)].id)} />
  </section>;
}
