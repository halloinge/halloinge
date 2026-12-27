import { pairedDeviceHeaders } from "@/lib/devicePairing";

export type Memory = { id: string; title: string };
export type Story = { title: string; photo: string; voice: string; x: number; y: number; map?: string };
const objectId = /^[a-f0-9]{24}$/;
const picture = (value: unknown) => typeof value === "string" && value.startsWith("data:image/jpeg;base64,/9j/");

export function storyDetail(value: unknown): Story {
  const item = value as Story;
  if (!item || !picture(item.photo) || (item.map !== undefined && !picture(item.map)) ||
      typeof item.title !== "string" || typeof item.voice !== "string" ||
      !/^data:audio\/(ogg|mp4|webm);base64,/.test(item.voice) ||
      ![item.x, item.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) throw new Error("Invalid story");
  return item;
}

export async function storyRequest(signal: AbortSignal, id?: string) {
  if (id !== undefined && !objectId.test(id)) throw new Error("Invalid story ID");
  const response = await fetch("/api/device-pairing/stories" + (id ? "/" + id : ""), {
    signal, headers: pairedDeviceHeaders(), cache: "no-store",
  });
  if (!response.ok) throw new Error("Story unavailable");
  return response.json();
}

export function visibleMemories(value: unknown): Memory[] {
  const results = (value as { results?: Memory[] })?.results;
  if (!Array.isArray(results)) return [];
  return results.filter(entry => entry && typeof entry.id === "string" &&
    objectId.test(entry.id) && typeof entry.title === "string" && entry.title.trim());
}
