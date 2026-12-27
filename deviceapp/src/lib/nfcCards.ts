import { cardApps, executePhotoAction, type NfcCard } from "./photoButtons";
import type { MainMenuView } from "../apps/routes";

export type CardContext = Omit<Parameters<typeof executePhotoAction>[1], "navigate"> & {
  cards?: NfcCard[];
  books?: readonly { id: string }[];
  setAlbum?: (id: string | null) => void;
  setBook?: (id: string | null) => void;
  view: MainMenuView | "home" | null;
  navigate: (view: MainMenuView | "home") => void;
  call: { contact: { id: string } | null; callId: string | null; phase: string };
  acceptCall?: () => Promise<void>;
  hangUp: () => void;
  station: string | null;
  stopRadio: () => void;
  playlists: readonly { playlistId: string }[];
  playlist: string | null;
  playPlaylist: (id: string) => Promise<{ ok: boolean }>;
  stopPlaylist: () => Promise<unknown>;
};

// Keep the original view and the identity of the action actually started by
// this placement. Unrelated calls, playback and manual navigation take priority.
export function beginCard(uid: string, current: () => CardContext) {
  const initial = current();
  const previous = initial.view;
  const card = initial.cards?.find(item => item.uid === uid);
  if (!card || initial.busy || !previous) return;
  if (initial.call.phase === "incoming") {
    const { callId, contact } = initial.call;
    if (!callId || !contact || card.action !== "call" || card.target !== contact.id ||
        !initial.enabled.includes("call") || !initial.contacts.some(item => item.id === contact.id) ||
        !initial.acceptCall) return;
    let released = false;
    void initial.acceptCall().catch(() => undefined);
    return {
      observe() {},
      release() {
        if (released) return;
        released = true;
        const state = current();
        if (state.call.callId === callId && state.call.contact?.id === contact.id &&
            ["connecting", "active"].includes(state.call.phase)) state.hangUp();
      },
    };
  }
  if (initial.call.phase !== "idle") return;
  const { action, target } = card;
  const app = cardApps.find(id => id === target);
  if (!initial.enabled.includes(action === "app" ? app ?? "" : action === "book" ? "photos" : action)) return;
  if (action === "book" && (!initial.setBook || !initial.books?.some(book => book.id === target))) return;
  if (action === "app" && !app) return;
  if (action === "spotify" && !initial.playlists.some(item => item.playlistId === target)) return;
  if (action === "call" && !initial.contacts.some(item => item.id === target)) return;
  if (action === "radio" && !initial.stations.some(item => item.id === target)) return;

  let released = false;
  let opened: MainMenuView | undefined;
  let callId: string | null = null;
  let playing = false;
  const observe = () => {
    const { call } = current();
    if (action === "call" && !callId && call.phase === "outgoing" && call.contact?.id === target) {
      callId = call.callId;
    }
  };
  const navigate = (view: MainMenuView) => {
    if (released || current().view !== previous) return;
    opened = view;
    current().navigate(view);
  };
  const stop = () => {
    const state = current();
    if (action === "call" && callId && callId === state.call.callId &&
      ["outgoing", "connecting", "active"].includes(state.call.phase)) state.hangUp();
    if (action === "book") state.setBook?.(null);
    if (action === "photos" && target) state.setAlbum?.(null);
    if (action === "radio" && state.station === target) state.stopRadio();
    if (action === "spotify" && playing &&
      (state.playlist === target || state.playlist === initial.playlist)) {
      void state.stopPlaylist().catch(() => undefined);
    }
  };
  async function start() {
    if (action === "book" && target) {
      initial.setBook?.(target);
      navigate("photos");
    } else if (action === "app" && app) navigate(app);
    else if (action === "spotify" && target) {
      playing = (await initial.playPlaylist(target)).ok;
      if (playing) navigate("spotify-play");
    } else if (action === "photos" || action === "radio" || action === "call") {
      await executePhotoAction({ action, target }, { ...initial, navigate: view => {
        if (action === "photos" && target) initial.setAlbum?.(target);
        navigate(view);
      } });
    }
    // A card can be lifted while the player is still starting.
    if (released && action !== "call") stop();
  }
  void start().catch(() => undefined);
  return {
    observe,
    release() {
      if (released) return;
      observe();
      released = true;
      stop();
      const state = current();
      if (opened && (state.view === opened || (opened === "music-making" && state.view === "music-making-play"))) {
        state.navigate(previous);
      }
    },
  };
}
