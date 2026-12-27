export const PHOTO_HUNT_TASK_IDS = [
  "red",
  "soft",
  "holiday",
  "sound",
  "blue",
  "round",
  "scent",
  "wood",
  "pattern",
  "smile",
  "favorite",
  "keepsake",
] as const;

export type PhotoHuntTaskId = (typeof PHOTO_HUNT_TASK_IDS)[number];

export type PhotoHuntTask = {
  id: PhotoHuntTaskId;
  prompt: string;
  companionLabel: string;
  image: string;
  imageAlt: string;
};

export const PHOTO_HUNT_TASKS: readonly PhotoHuntTask[] = [
  {
    id: "red",
    prompt: "Finde etwas Rotes.",
    companionLabel: "Etwas Rotes",
    image: "/foto-schatzsuche/rot.jpg",
    imageAlt: "Rote Tasse und rotes Tuch in einem warmen Wohnzimmer",
  },
  {
    id: "soft",
    prompt: "Finde etwas Weiches.",
    companionLabel: "Etwas Weiches",
    image: "/foto-schatzsuche/weich.jpg",
    imageAlt: "Weiche Decken und ein gestrickter Schal auf einem Sessel",
  },
  {
    id: "holiday",
    prompt: "Finde etwas, das dich an Urlaub erinnert.",
    companionLabel: "Eine Urlaubserinnerung",
    image: "/foto-schatzsuche/urlaub.jpg",
    imageAlt: "Muschel, Küstenfoto und Sonnenhut auf einem Holztisch",
  },
  {
    id: "sound",
    prompt: "Finde etwas, das schön klingt.",
    companionLabel: "Etwas mit schönem Klang",
    image: "/foto-schatzsuche/klang.jpg",
    imageAlt: "Messingglocke, Spieluhr und Windspiel im Abendlicht",
  },
  {
    id: "blue",
    prompt: "Finde etwas Blaues.",
    companionLabel: "Etwas Blaues",
    image: "/foto-schatzsuche/blau.jpg",
    imageAlt: "Blaue Vase, blaues Buch und blaue Schale auf einer Holzkommode",
  },
  {
    id: "round",
    prompt: "Finde etwas Rundes.",
    companionLabel: "Etwas Rundes",
    image: "/foto-schatzsuche/rund.jpg",
    imageAlt: "Runder Teller, Orange und runde Tischuhr auf einem Tisch",
  },
  {
    id: "scent",
    prompt: "Finde etwas, das gut riecht.",
    companionLabel: "Etwas mit gutem Duft",
    image: "/foto-schatzsuche/duft.jpg",
    imageAlt: "Lavendel, Zitrone, Naturseife und Rosmarin auf einem Holztisch",
  },
  {
    id: "wood",
    prompt: "Finde etwas aus Holz.",
    companionLabel: "Etwas aus Holz",
    image: "/foto-schatzsuche/holz.jpg",
    imageAlt: "Holzlöffel, geschnitzte Schachtel und Holzbürste",
  },
  {
    id: "pattern",
    prompt: "Finde etwas mit einem Muster.",
    companionLabel: "Etwas mit Muster",
    image: "/foto-schatzsuche/muster.jpg",
    imageAlt: "Gemusterte Decke und bemalte Keramikschale in warmen Farben",
  },
  {
    id: "smile",
    prompt: "Finde etwas, das dich zum Lächeln bringt.",
    companionLabel: "Etwas zum Lächeln",
    image: "/foto-schatzsuche/laecheln.jpg",
    imageAlt: "Lieblingstasse, Gartenblumen und ein kleines Erinnerungsstück",
  },
  {
    id: "favorite",
    prompt: "Finde etwas, das du gern benutzt.",
    companionLabel: "Etwas gern Benutztes",
    image: "/foto-schatzsuche/gern-benutzt.jpg",
    imageAlt: "Lesebrille, Notizbuch, Füller und Teetasse am Fenster",
  },
  {
    id: "keepsake",
    prompt: "Finde etwas, das schon lange bei dir ist.",
    companionLabel: "Ein langjähriger Begleiter",
    image: "/foto-schatzsuche/lange-bei-dir.jpg",
    imageAlt: "Alter Schlüssel, Taschenuhr und hölzerner Bilderrahmen",
  },
] as const;

export type PhotoHuntMessage =
  | { type: "photo-hunt.start"; taskId: PhotoHuntTaskId }
  | { type: "photo-hunt.found"; taskId: PhotoHuntTaskId }
  | { type: "photo-hunt.complete"; taskId: PhotoHuntTaskId }
  | { type: "photo-hunt.next"; taskId: PhotoHuntTaskId }
  | { type: "photo-hunt.stop" }
  | { type: "photo-hunt.close" };

export function isPhotoHuntTaskId(value: unknown): value is PhotoHuntTaskId {
  return PHOTO_HUNT_TASK_IDS.includes(value as PhotoHuntTaskId);
}

export function isPhotoHuntMessage(
  value: Record<string, unknown>,
): value is PhotoHuntMessage {
  if (value.type === "photo-hunt.close" || value.type === "photo-hunt.stop") {
    return true;
  }
  return (
    (value.type === "photo-hunt.start" ||
      value.type === "photo-hunt.found" ||
      value.type === "photo-hunt.complete" ||
      value.type === "photo-hunt.next") &&
    isPhotoHuntTaskId(value.taskId)
  );
}

export function photoHuntTask(taskId: PhotoHuntTaskId): PhotoHuntTask {
  return PHOTO_HUNT_TASKS.find(({ id }) => id === taskId) || PHOTO_HUNT_TASKS[0];
}

export function nextPhotoHuntTaskId(
  taskId: PhotoHuntTaskId,
): PhotoHuntTaskId {
  const index = PHOTO_HUNT_TASKS.findIndex(({ id }) => id === taskId);
  return PHOTO_HUNT_TASKS[(index + 1) % PHOTO_HUNT_TASKS.length].id;
}
