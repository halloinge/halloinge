import { z } from "zod";

const media = z.string().regex(/^[a-f0-9]{24}$/);
export const audiobooks = z.array(z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(64),
  cover: media,
  chapters: z.array(media).min(1).max(24).refine(ids => new Set(ids).size === ids.length),
}).strict()).max(16).refine(books => new Set(books.map(book => book.id)).size === books.length);

export type Audiobook = z.infer<typeof audiobooks>[number];
export type Position = { chapter: string; seconds: number };
export const PREVIEW_SECONDS = 30;
export const SLEEP_MS = 20 * 60 * 1000;

export function bookPosition(book: Audiobook, raw: string | null): Position {
  try {
    const data = JSON.parse(raw || "null");
    if (book.chapters.includes(data?.chapter) && Number.isFinite(data.seconds) && data.seconds >= 0) {
      return { chapter: data.chapter, seconds: data.seconds };
    }
  } catch { /* Discard corrupt entries. */ }
  return { chapter: book.chapters[0], seconds: 0 };
}

type Playback = "idle" | "loading" | "playing" | "sample" | "error" | "wifi" | "finished";
type Loader = (id: string, signal: AbortSignal) => Promise<HTMLAudioElement>;
export type BookState = { status: Playback; position: Position; saved: boolean };

// Keep the bookmark independent of transient audio elements. A sample must
// never rewind an existing bookmark, even if the card is lifted mid-sample.
export class BookPlayer {
  private request?: AbortController;
  private audio?: HTMLAudioElement;
  private preview = false;
  private level = 1;
  private readonly key: string;
  state: BookState;

  constructor(private book: Audiobook, patient: string, private load: Loader,
    private notify: (state: BookState) => void) {
    this.key = "inge.book." + patient + "." + book.id;
    let raw = null;
    try { raw = localStorage.getItem(this.key); } catch { /* Storage is optional. */ }
    this.state = { status: "idle", position: bookPosition(book, raw), saved: true };
  }

  private update(patch: Partial<BookState>) {
    this.state = { ...this.state, ...patch };
    this.notify(this.state);
  }

  volume(level: number) {
    this.level = Math.min(1, Math.max(0, level));
    if (this.audio) this.audio.volume = this.level;
  }

  private save(position: Position) {
    try {
      localStorage.setItem(this.key, JSON.stringify(position));
      this.update({ position, saved: true });
    } catch { this.update({ position, saved: false }); }
  }

  private checkpoint() {
    const audio = this.audio;
    if (!audio || this.preview || audio.readyState < 1 || !Number.isFinite(audio.currentTime)) return;
    this.save({ chapter: this.state.position.chapter, seconds: audio.currentTime });
  }

  stop(status: Playback = "idle") {
    this.request?.abort();
    this.request = undefined;
    const audio = this.audio;
    if (audio) {
      this.checkpoint();
      audio.onended = audio.onpause = audio.onloadedmetadata = audio.ontimeupdate = audio.onerror = null;
      audio.pause();
      URL.revokeObjectURL(audio.src);
      this.audio = undefined;
    }
    this.update({ status });
  }

  sleepTimer(onExpired: () => void) {
    const timeout = setTimeout(() => { this.stop(); onExpired(); }, SLEEP_MS);
    return () => clearTimeout(timeout);
  }

  async play(mode: "resume" | "restart" | "sample" = "resume") {
    this.stop();
    const { chapter, seconds } = this.state.position;
    const preview = mode === "sample";
    this.preview = preview;
    const controller = new AbortController();
    this.request = controller;
    const current = () => !controller.signal.aborted;
    this.update({ status: "loading" });
    try {
      const audio = await this.load(preview ? this.book.chapters[0] : chapter, controller.signal);
      if (!current()) { URL.revokeObjectURL(audio.src); return; }
      this.audio = audio;
      audio.volume = this.level;
      audio.onerror = () => this.stop("error");
      audio.onpause = () => { if (!audio.ended) this.stop(); };
      audio.onended = () => {
        this.stop();
        if (preview) return;
        const next = this.book.chapters[this.book.chapters.indexOf(chapter) + 1];
        this.save({ chapter: next ?? this.book.chapters[0], seconds: 0 });
        if (next) void this.play();
        else this.update({ status: "finished" });
      };
      audio.ontimeupdate = () => {
        if (preview && audio.currentTime >= PREVIEW_SECONDS) this.stop();
        if (!preview && Math.abs(audio.currentTime - this.state.position.seconds) >= 5) this.checkpoint();
      };
      const start = () => {
        if (!current()) return;
        audio.currentTime = mode === "resume" && seconds < audio.duration ? seconds : 0;
        void audio.play().then(() => {
          if (current()) this.update({ status: preview ? "sample" : "playing" });
        }).catch(() => { if (current()) this.stop("error"); });
      };
      if (audio.readyState >= 1) start();
      else audio.onloadedmetadata = start;
    } catch (error) {
      if (current()) this.stop(error instanceof Error && error.message === "waiting-for-wifi" ? "wifi" : "error");
    }
  }
}
