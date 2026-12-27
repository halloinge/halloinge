import type { CardActivationMode } from "./deviceUi";

export const GUIDE_SPEECH = {
  welcome: "Willkommen. Ich erkläre dir das Gerät. Du kannst einfach zuhören. Unten rechts geht es mit „Weiter“ zur nächsten Info.",
  direct: "Tippe auf ein Bild im Hauptmenü. Dann öffnet sich die App.",
  selectThenOpen: "Tippe auf ein Bild im Hauptmenü. Es wird markiert. Tippe noch einmal darauf. Dann öffnet sich die App.",
  doubleTap: "Tippe zweimal kurz hintereinander auf ein Bild im Hauptmenü. Dann öffnet sich die App.",
  navigation: "Unten kannst du mit „Zurück“ und „Weiter“ blättern. In der Mitte siehst du, wo du bist.",
  back: "Oben links gehst du mit „Zurück“ eine Ebene höher. Von hier kommst du so zum Hauptmenü.",
  practice: "Übungsanruf starten und den Klingelton anhören. Beim Annehmen erscheinen das eigene Kamerabild und der Mikrofonbalken. Niemand wird angerufen.",
  ready: "Probiere es in Ruhe aus. Im Hauptmenü findest du deine Apps. Diese Anleitung kannst du jederzeit wieder öffnen.",
} as const;
export type GuideSpeechId = keyof typeof GUIDE_SPEECH;

export function guideSteps(mode: CardActivationMode) {
  return [
    { id: "welcome", title: "Willkommen", image: "listen" },
    { id: mode, title: "Eine App öffnen", image: "touch-v2" },
    { id: "navigation", title: "Weiter und zurück", image: "navigation-v2" },
    { id: "back", title: "Zum Hauptmenü", image: "back-v2" },
    { id: "practice", title: "Anrufen üben", image: "listen" },
    { id: "ready", title: "In deinem Tempo", image: "listen" },
  ] as const;
}

export function resumeGuide(saved: string | null, count: number) {
  const index = Number(saved);
  return Number.isInteger(index) && index >= 0 && index < count ? index : 0;
}
