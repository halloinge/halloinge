import { useContext, useEffect, useState } from "react";
import { AccessibleButton, ContentNavigation, PatientScreen, SplitDetailLayout } from "@/components/DeviceUI";
import { useDeviceControl, useRegisterActiveAppControls } from "../DeviceControl";
import { getDeviceCredential } from "@/lib/devicePairing";
import { BookPlayer, type Audiobook, type BookState } from "@/lib/audiobooks";
import { BookCardContext } from "@/lib/BookCardContext";
import { loadDeviceMailbox } from "./familyMailbox";
import styles from "./audiobookShelf.module.scss";

async function load(id: string, type: "audio" | "image", signal: AbortSignal) {
  const credential = getDeviceCredential();
  if (!credential) throw new Error();
  const [media] = await loadDeviceMailbox(credential, signal, [], { kind: "media", id });
  if (media && media.contentType.startsWith(type + "/") && !signal.aborted) return media.src;
  if (media) URL.revokeObjectURL(media.src);
  throw new Error();
}

async function chapter(id: string, signal: AbortSignal) {
  return new Audio(await load(id, "audio", signal));
}

type Props = { books: Audiobook[]; patient: string; onReturn: () => void };
export default function AudiobookShelf(props: Props) {
  const card = useContext(BookCardContext);
  const [selection, select] = useState(props.books.findIndex(book => book.id === card.id));
  const index = Math.max(0, Math.min(selection, props.books.length - 1));
  const book = props.books[index];
  return <Reader key={[props.patient, book.id, ...book.chapters].join(":")} {...props} book={book}
    index={index} select={select} automatic={book.id === card.id} />;
}

function Reader({ book, books, patient, index, select, automatic, onReturn }: Props & {
  book: Audiobook; index: number; select: (index: number) => void; automatic: boolean;
}) {
  const { busy } = useContext(BookCardContext);
  const { effectiveVolumePercent } = useDeviceControl();
  const [cover, setCover] = useState("");
  const [sleep, setSleep] = useState(false);
  const [latest, setLatest] = useState<BookState>();
  const [player] = useState(() => new BookPlayer(book, patient, chapter, setLatest));
  const { position, saved, status } = latest ?? player.state;
  const active = ["loading", "playing", "sample"].includes(status);
  useEffect(() => {
    const controller = new AbortController();
    let src = "";
    void load(book.cover, "image", controller.signal).then(url => {
      if (controller.signal.aborted) return URL.revokeObjectURL(url);
      src = url;
      setCover(url);
    }).catch(() => setCover(""));
    return () => { controller.abort(); if (src) URL.revokeObjectURL(src); };
  }, [book.cover]);

  useEffect(() => player.volume(effectiveVolumePercent / 100), [player, effectiveVolumePercent]);
  useEffect(() => {
    const stop = () => player.stop();
    window.addEventListener("pagehide", stop);
    if (automatic) void player.play();
    return () => { window.removeEventListener("pagehide", stop); stop(); };
  }, [player, automatic]);
  useEffect(() => { if (busy) player.stop(); }, [busy, player]);
  useEffect(() => {
    if (!sleep) return;
    return player.sleepTimer(() => setSleep(false));
  }, [player, sleep]);

  const change = (offset: number) => {
    const next = index + offset;
    if (books[next] && !automatic) select(next);
    return { message: books[automatic ? index : next]?.title ?? "Kein weiteres Buch." };
  };
  const play = (mode: "resume" | "sample" | "restart") => {
    if (busy) return { message: "Die Wiedergabe ist gerade nicht möglich." };
    if (active && mode === "resume") { player.stop(); return { message: "Pausiert." }; }
    void player.play(mode);
    return { message: "Die Wiedergabe wird vorbereitet." };
  };
  const timer = () => {
    setSleep(!sleep);
    return { message: sleep ? "Timer ausgeschaltet." : "Die Wiedergabe endet in 20 Minuten." };
  };
  useRegisterActiveAppControls({
    id: "photos", label: "Hörbücher",
    back: () => { onReturn(); return { message: "Zurück zum Fotoalbum." }; },
    previous: () => change(-1), next: () => change(1),
    actions: [
      { id: "read_book", description: "Hörbuch abspielen oder pausieren.", execute: () => play("resume"), endAssistantSession: true },
      { id: "sample_book", description: "Hörprobe abspielen.", execute: () => play("sample"), endAssistantSession: true },
      { id: "restart_chapter", description: "Zum Kapitelanfang springen.", execute: () => play("restart"), endAssistantSession: true },
      { id: "sleep_timer", description: "Einschlaftimer umschalten.", execute: timer },
    ],
    getState: () => ({ title: book.title, status, timer: sleep }),
  });

  const number = book.chapters.indexOf(position.chapter) + 1;
  const elapsed = Math.floor(position.seconds / 60) + " Min. " + Math.floor(position.seconds % 60) + " Sek.";
  return <PatientScreen ariaLabel="Hörbücher" title="Hörbücher" onReturn={onReturn}
    returnAriaLabel="Zurück zum Fotoalbum" contentClassName={styles.viewport}
    footer={!automatic && books.length > 1 && <ContentNavigation ariaLabel="Hörbücher"
      previousAriaLabel="Vorheriges Hörbuch" nextAriaLabel="Nächstes Hörbuch" previousDisabled={index === 0}
      nextDisabled={index === books.length - 1} onPrevious={() => change(-1)} onNext={() => change(1)}
      status={<>Buch {index + 1} von {books.length}</>} />}>
    <SplitDetailLayout visual={cover ? <img className={styles.cover} src={cover} alt="" /> : <span>Titelbild fehlt</span>}>
      <div className={styles.controls}>
        <h2>{book.title}</h2>
        <p>Kapitel {number} von {book.chapters.length} · {elapsed}</p>
        <AccessibleButton disabled={busy} onClick={() => play("resume")}>
          {status === "loading" ? "Laden abbrechen" : active ? "Pause" :
            position.seconds || number > 1 ? "Weiterhören" : "Anhören"}
        </AccessibleButton>
        <AccessibleButton disabled={busy} onClick={() => play("restart")}>Zum Kapitelanfang</AccessibleButton>
        <AccessibleButton aria-pressed={sleep} onClick={timer}>
          {sleep ? "Timer ausschalten" : "In 20 Minuten stoppen"}
        </AccessibleButton>
        {!active && <AccessibleButton disabled={busy} onClick={() => play("sample")}>Hörprobe</AccessibleButton>}
        <div role="status">
          {status === "sample" && "Hörprobe läuft."}
          {status === "error" && "Das Kapitel konnte nicht geladen werden. Bitte erneut versuchen."}
          {status === "wifi" && "Für dieses Kapitel wird WLAN benötigt."}
          {status === "finished" && "Das Hörbuch ist zu Ende."}
          {!saved && "Das Lesezeichen konnte nicht gespeichert werden."}
        </div>
      </div>
    </SplitDetailLayout>
  </PatientScreen>;
}
