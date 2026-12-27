import {
  MAIN_MENU_APP_IDS,
  MAIN_MENU_APP_LABELS,
  MAIN_MENU_APP_VOICE_VIEWS,
  type MainMenuAppId,
} from "@/components/MainMenu/mainMenuApps";
import { appIdForView, appTarget, type BuiltinView } from "./routes";
import type { DeviceAppModule } from "./module";
import tvGuide from "./builtins/tv-guide";
import kitchen from "./builtins/kitchen";
import outfit from "./builtins/outfit";
import departures from "./builtins/departures";
import instructions from "./builtins/instructions";
import mealPlan from "./builtins/meal-plan";
import guide from "./builtins/guide";
import whatsapp from "./builtins/whatsapp";
import assistant from "./builtins/assistant";
import medicationPlan from "./builtins/medication-plan";
import medicationStation from "./builtins/medication-station";
import weather from "./builtins/weather";
import homeAssistant from "./builtins/home-assistant";
import radio from "./builtins/radio";
import news from "./builtins/news";
import spotify from "./builtins/spotify";
import musicMaking from "./builtins/music-making";
import youtube from "./builtins/youtube";
import calendar from "./builtins/calendar";
import providers from "./builtins/providers";
import activation from "./builtins/activation";
import movement from "./builtins/movement";
import gait from "./builtins/gait";
import biography from "./builtins/biography";
import painting from "./builtins/painting";
import reader from "./builtins/reader";
import scanner from "./builtins/scanner";
import photos from "./builtins/photos";
import pictureQuiz from "./builtins/picture-quiz";
import wordGuess from "./builtins/word-guess";
import sudoku from "./builtins/sudoku";
import photoHunt from "./builtins/photo-hunt";
import call from "./builtins/call";
import clock from "./builtins/clock";
import brightness from "./builtins/brightness";
import medicationIntake from "./builtins/medication-intake";
import fallDetection from "./builtins/fall-detection";

// Exhaustiveness and module identity are checked at compile time. No path or
// module name is taken from a downloaded package.
export const deviceApps: { [K in MainMenuAppId]: DeviceAppModule & { id: K } } = {
  "tv-guide": tvGuide,
  "kitchen": kitchen,
  "outfit": outfit,
  "departures": departures,
  "instructions": instructions,
  "meal-plan": mealPlan,
  guide,
  whatsapp,
  assistant,
  "medication-plan": medicationPlan,
  "medication-station": medicationStation,
  weather,
  "home-assistant": homeAssistant,
  radio,
  news,
  spotify,
  "music-making": musicMaking,
  youtube,
  calendar,
  providers,
  activation,
  movement,
  gait,
  biography,
  painting,
  reader,
  scanner,
  photos,
  "picture-quiz": pictureQuiz,
  "word-guess": wordGuess,
  sudoku,
  "photo-hunt": photoHunt,
  call,
  clock,
  brightness,
  "medication-intake": medicationIntake,
  "fall-detection": fallDetection,
};

export function deviceAppForView(view: BuiltinView): DeviceAppModule {
  return deviceApps[appIdForView(view)];
}

export function builtinTile(id: MainMenuAppId) {
  const { icon, iconClassName } = deviceApps[id];
  const nativeHomeAssistant = id === "home-assistant" && Boolean(window.avatarmedikiShell?.homeAssistant);
  return {
    id,
    icon,
    iconClassName,
    label: nativeHomeAssistant ? "Home Assistant" : MAIN_MENU_APP_LABELS[id],
    target: appTarget(id),
    voiceView: MAIN_MENU_APP_VOICE_VIEWS[id],
  };
}

export const persistentApps = MAIN_MENU_APP_IDS.flatMap(id => {
  const app = deviceApps[id];
  return app.persistent ? [app] : [];
});
