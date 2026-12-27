import { z } from "zod";

const buttonFields = z.object({
  name: z.string().trim().min(1).max(28),
  image: z.string().max(200000).regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/).optional(),
  action: z.enum(["call", "radio", "photos", "tv-guide"]),
  target: z.string().regex(/^[a-z0-9-]{1,48}$/i).optional(),
}).strict();

function validAlbum(id?: string) { return id === undefined || z.string().uuid().safeParse(id).success; }
const photoButton = buttonFields.refine(item => item.action === "tv-guide"
  ? item.target === "ard" || item.target === "zdf"
  : item.action === "photos" ? validAlbum(item.target) : Boolean(item.target));

export const cardApps = ["weather", "music-making", "painting", "sudoku", "word-guess", "clock"] as const;
export const nfcCards = z.array(buttonFields.extend({
  uid: z.string().regex(/^(?:[A-F0-9]{8}|[A-F0-9]{14}|[A-F0-9]{16}|[A-F0-9]{20})$/),
  action: z.enum(["call", "radio", "photos", "spotify", "app", "book"]),
}).refine(item => {
  if (item.action === "book") return z.string().uuid().safeParse(item.target).success;
  if (item.action === "app") return cardApps.some(id => id === item.target);
  if (item.action === "spotify") return /^[a-zA-Z0-9]{22}$/.test(item.target ?? "");
  return item.action === "photos" ? validAlbum(item.target) : Boolean(item.target);
})).max(8).refine(items => new Set(items.map(item => item.uid)).size === items.length);
export type NfcCard = z.infer<typeof nfcCards>[number];

export type PhotoButton = z.infer<typeof photoButton>;
export const photoButtons = z.array(photoButton).max(4);

type ActionContext = {
  enabled: readonly string[];
  contacts: readonly { id: string }[];
  stations: readonly { id: string }[];
  busy: boolean;
  startCall: (id: string) => Promise<boolean>;
  startRadio: (id: string) => Promise<{ ok: boolean }>;
  albums?: readonly { id: string }[];
  navigate: (view: "radio-play" | "photos" | "tv-guide") => void;
};

// Resolve every invocation against the current profile, including physical shortcuts.
export async function executePhotoAction(button: Pick<PhotoButton, "action" | "target">, context: ActionContext) {
  const { action, target } = button;
  if (context.busy || !context.enabled.includes(action)) return false;
  if (action === "photos") {
    if (target && !context.albums?.some(album => album.id === target)) return false;
    context.navigate("photos");
    return true;
  }
  if (!target) return false;
  if (action === "tv-guide" && (target === "ard" || target === "zdf")) {
    context.navigate("tv-guide");
    return true;
  }
  if (action === "call" && context.contacts.some(item => item.id === target)) {
    return context.startCall(target);
  }
  if (action === "radio" && context.stations.some(item => item.id === target)) {
    const result = await context.startRadio(target);
    if (result.ok) context.navigate("radio-play");
    return result.ok;
  }
  return false;
}
