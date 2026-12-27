import pianoImage from "@/assets/music-making/piano.png";
import glockenspielImage from "@/assets/music-making/glockenspiel.png";
import drumsImage from "@/assets/music-making/drums.png";
import type { MusicInstrumentId } from "./musicProtocol";

export const MUSIC_INSTRUMENTS = [
  {
    id: "piano",
    label: "Klavier",
    description: "Helle und tiefe Töne spielen",
    image: pianoImage,
  },
  {
    id: "glockenspiel",
    label: "Glockenspiel",
    description: "Klare, klingende Töne spielen",
    image: glockenspielImage,
  },
  {
    id: "drums",
    label: "Trommeln",
    description: "Rhythmen und Schlagklänge spielen",
    image: drumsImage,
  },
] as const satisfies ReadonlyArray<{
  id: MusicInstrumentId;
  label: string;
  description: string;
  image: string;
}>;

export function musicInstrumentLabel(id: MusicInstrumentId) {
  return MUSIC_INSTRUMENTS.find((instrument) => instrument.id === id)?.label || id;
}
