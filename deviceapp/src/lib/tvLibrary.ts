import { z } from "zod";

export const liveStreams = {
  ard: { title: "Das Erste live", url: "https://daserste-live.ard-mcdn.de/daserste/live/hls/de/master.m3u8" },
  zdf: { title: "ZDF live", url: "https://zdf-hls-15.akamaized.net/hls/live/2016498/de/veryhigh/master.m3u8" },
};
const programme = z.enum(["tagesschau", "kompakt", "journal", "update"]);
const edition = z.object({
  id: z.union([programme, z.string().uuid()]), title: z.string().min(1).max(180), url: z.string().url().max(1024),
}).refine(value => {
  try {
    const url = new URL(value.url);
    const ard = value.id === "tagesschau" || value.id === "kompakt";
    if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash || !url.pathname.endsWith(".mp4")) return false;
    if (programme.safeParse(value.id).success) return url.host === (ard ? "tagesschau-progressive.ard-mcdn.de" : "nrodlzdf-a.akamaihd.net");
    return /^[a-z0-9-]+\.ard-mcdn\.de$/i.test(url.host) ||
      ["cdn-storage.br.de", "nrodlzdf-a.akamaihd.net", "tvdlzdf-a.akamaihd.net", "odmdr-a.akamaihd.net"].includes(url.host);
  } catch { return false; }
});
export const tvLibrary = z.object({
  favorites: z.array(z.union([programme, z.enum(["ard", "zdf"])])).max(6),
  editions: z.array(edition).max(12),
  series: z.array(z.object({ id: z.string().uuid(), topic: z.string(), channel: z.string() })).max(8).optional(),
  links: z.array(z.object({
    id: z.string().uuid(), name: z.string().min(1).max(40),
    url: z.string().url().max(800).regex(/^https:\/\/[a-z\d.-]+\.[a-z]{2,}\/[^?#]+\.(mp4|webm)$/i),
  })).max(6),
});

export type TvItem = { id: string; title: string; url: string; live?: boolean; position?: number; previous?: boolean };

export function loadChoices(tv: z.infer<typeof tvLibrary>, read: (id: string) => string | null) {
  const choices: TvItem[] = [];
  for (const id of [...tv.favorites, ...(tv.series || []).map(series => series.id)]) {
    if (id === "ard" || id === "zdf") {
      choices.push({ id, ...liveStreams[id], live: true });
      continue;
    }
    const latest = tv.editions.find(item => item.id === id);
    let saved: TvItem | undefined;
    try {
      const parsed = JSON.parse(read(id) || "null");
      const source = edition.safeParse(parsed);
      if (source.success && source.data.id === id && Number.isFinite(parsed.position) && parsed.position > 0) {
        saved = { ...source.data, position: parsed.position, previous: true };
      }
    } catch { /* Corrupt bookmarks never block the current programme. */ }
    if (saved) choices.push(saved);
    if (latest && latest.url !== saved?.url) choices.push(latest);
  }
  for (const item of tv.links) {
    let position: number | undefined;
    try {
      const saved = JSON.parse(read(item.id) || "null");
      if (saved?.url === item.url && Number.isFinite(saved.position) && saved.position > 0) position = saved.position;
    } catch { /* No local bookmark. */ }
    choices.push({ id: item.id, title: item.name, url: item.url, position });
  }
  return choices;
}
