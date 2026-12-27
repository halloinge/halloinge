import { exerciseSource } from "@/lib/callExercises";

export type WatchCommand =
  | { type: "watch.open" | "watch.close"; id: string }
  | { type: "watch.sync"; id: string; seconds: number; playing: boolean };

// Never accept remote URLs or arbitrary mailbox actions on the call channel.
export function readWatchCommand(data: unknown): WatchCommand | null {
  if (typeof data !== "string" || data.length > 200) return null;
  try {
    const message = JSON.parse(data);
    if (!message || typeof message.id !== "string" || (!exerciseSource(message.id) && !/^[a-f0-9]{24}$/.test(message.id))) return null;
    const { type, id, seconds, playing } = message;
    if (type === "watch.open" || type === "watch.close") return { type, id };
    if (type === "watch.sync" && typeof playing === "boolean" &&
        Number.isFinite(seconds) && seconds >= 0 && seconds <= 86400) {
      return { type, id, seconds, playing };
    }
  } catch { /* Other features also use this channel. */ }
  return null;
}
