export type ColoringRegion = {
  id: string;
  label: string;
  path: string;
};

export type ColoringTemplate = {
  id: string;
  name: string;
  description: string;
  regions: ColoringRegion[];
  decorations?: string[];
};

export const COLORING_TEMPLATES: readonly ColoringTemplate[] = [
  {
    id: "flower",
    name: "Große Blume",
    description: "Eine Blume mit großen Blütenblättern und einem Topf.",
    regions: [
      {
        id: "sun",
        label: "Sonne",
        path: "M690 70a48 48 0 1 0 96 0 48 48 0 1 0-96 0Z",
      },
      {
        id: "petal-top",
        label: "Oberes Blütenblatt",
        path: "M400 195C337 145 352 63 400 45c48 18 63 100 0 150Z",
      },
      {
        id: "petal-right",
        label: "Rechtes Blütenblatt",
        path: "M445 225c50-63 132-48 150 0-18 48-100 63-150 0Z",
      },
      {
        id: "petal-bottom",
        label: "Unteres Blütenblatt",
        path: "M400 260c63 50 48 132 0 150-48-18-63-100 0-150Z",
      },
      {
        id: "petal-left",
        label: "Linkes Blütenblatt",
        path: "M355 225c-50 63-132 48-150 0 18-48 100-63 150 0Z",
      },
      {
        id: "flower-center",
        label: "Blütenmitte",
        path: "M350 225a50 50 0 1 0 100 0 50 50 0 1 0-100 0Z",
      },
      {
        id: "stem",
        label: "Blumenstiel",
        path: "M383 275h34v180h-34Z",
      },
      {
        id: "leaf-left",
        label: "Linkes Blatt",
        path: "M382 360c-80-65-145-8-138 48 61 28 112 12 138-48Z",
      },
      {
        id: "leaf-right",
        label: "Rechtes Blatt",
        path: "M418 405c72-70 143-20 142 38-59 34-112 24-142-38Z",
      },
      {
        id: "pot",
        label: "Blumentopf",
        path: "M300 438h200l-28 105H328Z",
      },
    ],
  },
  {
    id: "butterfly",
    name: "Schmetterling",
    description: "Ein freundlicher Schmetterling mit großen Flügeln.",
    regions: [
      {
        id: "wing-upper-left",
        label: "Oberer linker Flügel",
        path: "M370 270C260 36 58 85 102 270c28 118 170 73 268 24Z",
      },
      {
        id: "wing-lower-left",
        label: "Unterer linker Flügel",
        path: "M366 300C245 298 112 330 138 458c25 121 186 69 238-94Z",
      },
      {
        id: "wing-upper-right",
        label: "Oberer rechter Flügel",
        path: "M430 270C540 36 742 85 698 270c-28 118-170 73-268 24Z",
      },
      {
        id: "wing-lower-right",
        label: "Unterer rechter Flügel",
        path: "M434 300c121-2 254 30 228 158-25 121-186 69-238-94Z",
      },
      {
        id: "body",
        label: "Körper",
        path: "M375 210c0-34 50-34 50 0l22 225c4 45-98 45-94 0Z",
      },
      {
        id: "head",
        label: "Kopf",
        path: "M365 184a35 35 0 1 0 70 0 35 35 0 1 0-70 0Z",
      },
      {
        id: "spot-left-top",
        label: "Linker oberer Flügelpunkt",
        path: "M188 190a48 48 0 1 0 96 0 48 48 0 1 0-96 0Z",
      },
      {
        id: "spot-left-bottom",
        label: "Linker unterer Flügelpunkt",
        path: "M224 378a38 38 0 1 0 76 0 38 38 0 1 0-76 0Z",
      },
      {
        id: "spot-right-top",
        label: "Rechter oberer Flügelpunkt",
        path: "M516 190a48 48 0 1 0 96 0 48 48 0 1 0-96 0Z",
      },
      {
        id: "spot-right-bottom",
        label: "Rechter unterer Flügelpunkt",
        path: "M500 378a38 38 0 1 0 76 0 38 38 0 1 0-76 0Z",
      },
    ],
    decorations: [
      "M385 155C350 90 305 88 292 120",
      "M415 155c35-65 80-67 93-35",
    ],
  },
  {
    id: "home",
    name: "Haus im Grünen",
    description: "Ein kleines Haus, Wolken, Sonne und ein Garten.",
    regions: [
      {
        id: "sun",
        label: "Sonne",
        path: "M650 90a55 55 0 1 0 110 0 55 55 0 1 0-110 0Z",
      },
      {
        id: "cloud-left",
        label: "Linke Wolke",
        path: "M72 135c5-43 67-54 87-18 37-25 92 1 85 45H72c-29 0-29-27 0-27Z",
      },
      {
        id: "hill-left",
        label: "Linker Hügel",
        path: "M0 365C130 218 270 222 410 365v195H0Z",
      },
      {
        id: "hill-right",
        label: "Rechter Hügel",
        path: "M340 365c140-128 318-122 460 8v187H340Z",
      },
      {
        id: "house-wall",
        label: "Hauswand",
        path: "M270 282h270v220H270Z",
      },
      {
        id: "roof",
        label: "Hausdach",
        path: "M225 292 405 142l180 150Z",
      },
      {
        id: "door",
        label: "Haustür",
        path: "M372 385h66v117h-66Z",
      },
      {
        id: "window-left",
        label: "Linkes Fenster",
        path: "M294 333h58v58h-58Z",
      },
      {
        id: "window-right",
        label: "Rechtes Fenster",
        path: "M458 333h58v58h-58Z",
      },
      {
        id: "tree-crown",
        label: "Baumkrone",
        path: "M614 292c-51-18-45-89 4-99 17-61 111-51 118 14 51 12 51 91-5 98Z",
      },
      {
        id: "tree-trunk",
        label: "Baumstamm",
        path: "M656 289h35v183h-35Z",
      },
    ],
    decorations: [
      "M323 333v58M294 362h58M487 333v58M458 362h58",
      "M405 142v-55h54v100",
      "M122 520c45-50 92-50 137 0M540 520c35-45 78-45 118 0",
    ],
  },
] as const;

