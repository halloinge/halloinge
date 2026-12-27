export type DrawingBackground = {
  id: string;
  name: string;
  description: string;
  src: string | null;
};

export const DRAWING_BACKGROUNDS: readonly DrawingBackground[] = [
  {
    id: "blank",
    name: "Leeres Blatt",
    description: "Eine freie weiße Malfläche.",
    src: null,
  },
  {
    id: "garden",
    name: "Garten",
    description: "Sonnenblume, Tulpen, Schmetterlinge und eine Gießkanne.",
    src: "/coloring-pages/garten.png",
  },
  {
    id: "coast",
    name: "An der Küste",
    description: "Leuchtturm, Segelboot, Sonne, Wolken und Wellen.",
    src: "/coloring-pages/kueste.png",
  },
  {
    id: "birdhouse",
    name: "Vogelhaus",
    description: "Ein Singvogel am Vogelhaus unter Mond und Sternen.",
    src: "/coloring-pages/vogelhaus.png",
  },
  {
    id: "mountain-lake",
    name: "Bergsee",
    description: "Eine Hütte zwischen Bergen, Tannen und einem ruhigen See.",
    src: "/coloring-pages/bergsee.png",
  },
  {
    id: "tea-time",
    name: "Teezeit",
    description: "Teekanne, Tasse, Gebäck und ein kleiner Blumenstrauß.",
    src: "/coloring-pages/teezeit.png",
  },
  {
    id: "bicycle",
    name: "Fahrradausflug",
    description: "Ein Fahrrad mit Blumenkorb an einem geschwungenen Weg.",
    src: "/coloring-pages/fahrrad.png",
  },
  {
    id: "cozy-cat",
    name: "Gemütliche Katze",
    description: "Eine schlafende Katze im Sessel neben Lampe und Zimmerpflanze.",
    src: "/coloring-pages/katze.png",
  },
  {
    id: "autumn-harvest",
    name: "Herbsternte",
    description: "Ein Erntekorb mit Obst, Kürbis, Trauben und Herbstblättern.",
    src: "/coloring-pages/herbsternte.png",
  },
  {
    id: "gramophone",
    name: "Alte Schallplatten",
    description: "Ein Grammophon mit Schallplatten und großen Musiknoten.",
    src: "/coloring-pages/grammophon.png",
  },
  {
    id: "apple-orchard",
    name: "Im Obstgarten",
    description: "Ein Apfelbaum mit Bank, Erntekorb und warmer Sonne.",
    src: "/coloring-pages/obstgarten.png",
  },
  {
    id: "windmill",
    name: "Windmühle",
    description: "Eine Windmühle zwischen Ähren und sanften Feldern.",
    src: "/coloring-pages/windmuehle.png",
  },
  {
    id: "bakery",
    name: "In der Backstube",
    description: "Brot, Brötchen, Rührschüssel, Nudelholz und Getreideähren.",
    src: "/coloring-pages/backstube.png",
  },
  {
    id: "sewing-room",
    name: "Im Nähzimmer",
    description: "Nähmaschine, Garn, Stoff, Wollknäuel und Schere.",
    src: "/coloring-pages/naehzimmer.png",
  },
  {
    id: "duck-pond",
    name: "Am Ententeich",
    description: "Zwei Enten zwischen Seerosen, Schilf und einer Libelle.",
    src: "/coloring-pages/ententeich.png",
  },
  {
    id: "vintage-car",
    name: "Ausflug mit dem Oldtimer",
    description: "Ein klassischer Wagen mit Picknickkorb an einer Landstraße.",
    src: "/coloring-pages/oldtimer.png",
  },
] as const;
