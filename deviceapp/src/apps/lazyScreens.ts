import { lazy } from "react";

// Screens with custom props are adapted by the built-ins. Share the lazy
// component across views that open the same screen in different modes.
export const DocumentCamera = lazy(() => import("@/components/DocumentCamera"));
export const HomeAssistantApp = lazy(() => import("@/components/MainMenu/HomeAssistantApp"));
export const LocalHomeAssistantApp = lazy(() => import("@/app/menu/LocalHomeAssistantApp"));
export const MovementCoach = lazy(() => import("@/components/MovementCoach"));
export const MusicMakingApp = lazy(() => import("@/components/MusicMaking"));
export const PhotoTreasureHunt = lazy(() => import("@/components/PhotoTreasureHunt"));
export const RadioApp = lazy(() => import("@/components/MainMenu/RadioApp"));
export const SpotifyApp = lazy(() => import("@/app/menu/SpotifyApp"));
export const WellbeingApp = lazy(() => import("@/components/MainMenu/WellbeingApp"));
export const YouTubeApp = lazy(() => import("@/app/menu/YouTubeApp"));
