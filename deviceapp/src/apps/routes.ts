import { youtubeRouteFromPathname } from "@/app/menu/youtubeRoutes";
import { MAIN_MENU_APP_IDS, type MainMenuAppId } from "@/components/MainMenu/mainMenuApps";
import { validMarketplaceId } from "./marketplace/id";

// Keep existing bookmarks and the names of the native and voice commands.
const aliases = { assistant: "scenarios", "medication-intake": "intake-detection" } as const;
type PrimaryView = Exclude<MainMenuAppId, keyof typeof aliases> | (typeof aliases)[keyof typeof aliases];
const players = {
  "radio-play": "radio",
  "spotify-play": "spotify",
  "music-making-play": "music-making",
  "youtube-play": "youtube",
} as const;
export type BuiltinView = PrimaryView | keyof typeof players;
export type MarketplaceView = `apps/${string}`;
export type MainMenuView = "menu" | BuiltinView | MarketplaceView;

export function appTarget(id: MainMenuAppId): PrimaryView {
  return id === "assistant" || id === "medication-intake" ? aliases[id] : id;
}

const viewOwners = new Map<BuiltinView, MainMenuAppId>();
const routes = new Map<string, MainMenuView>([
  ["/menu", "menu"],
  ["/menu/movement/gait", "gait"],
  ["/menu/movement/coach", "movement"],
]);
for (const id of MAIN_MENU_APP_IDS) {
  const view = appTarget(id);
  viewOwners.set(view, id);
  routes.set(`/menu/${view}`, view);
}
for (const view of Object.keys(players) as (keyof typeof players)[]) {
  viewOwners.set(view, players[view]);
  if (view !== "youtube-play") routes.set(`/menu/${players[view]}/play`, view);
}

export function appIdForView(view: BuiltinView): MainMenuAppId {
  const id = viewOwners.get(view);
  if (!id) throw new Error("Unregistered built-in view");
  return id;
}

export function isMarketplaceView(view: string): view is MarketplaceView {
  return view.startsWith("apps/") && validMarketplaceId(view.slice(5));
}

export function mainMenuViewFromPath(pathname: string): MainMenuView | null {
  const path = pathname.replace(/\/+$/, "");
  const registered = routes.get(path);
  if (registered) return registered;
  if (path.startsWith("/menu/")) {
    const view = path.slice("/menu/".length);
    if (isMarketplaceView(view)) return view;
  }
  const route = youtubeRouteFromPathname(path);
  if (!route) return null;
  return route.kind === "playlist-video" || route.kind === "search-video"
    ? "youtube-play" : "youtube";
}

export function mainMenuPath(view: MainMenuView) {
  if (view === "menu") return "/menu";
  if (view === "youtube-play") return "/menu/youtube";
  if (Object.hasOwn(players, view)) return `/menu/${players[view as keyof typeof players]}/play`;
  return `/menu/${view}`;
}
