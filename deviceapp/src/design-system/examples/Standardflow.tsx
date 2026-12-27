import { useState } from "react";
import { AccessibleButton, ScreenState, StandardFlow } from "@/components/DeviceUI";

const photos = [
  { title: "Am Bergsee", image: "bergsee" },
  { title: "Im Blumengarten", image: "blumengarten" },
  { title: "Auf dem Waldweg", image: "waldweg" },
];

export default function AlbumFlow() {
  const [index, setIndex] = useState(1);
  const [open, setOpen] = useState(true);
  const [favorites, setFavorites] = useState<number[]>([]);
  const photo = photos[index];
  const saved = favorites.includes(index);

  if (!open) {
    return (
      <ScreenState
        kind="info"
        title="Meine Fotos"
        description={`Zuletzt angesehen · ${photo.title}`}
        action={
          <AccessibleButton role="enter" intent="primary" onClick={() => setOpen(true)}>
            Album öffnen
          </AccessibleButton>
        }
      />
    );
  }

  return (
    <StandardFlow
      onReturn={() => setOpen(false)}
      returnAriaLabel="Zurück zu Meine Fotos"
      navigationLabel="Im Album blättern"
      description={photo.title}
      position={`Bild ${index + 1} von ${photos.length}`}
      atStart={index === 0}
      atEnd={index === photos.length - 1}
      onPrevious={() => setIndex(index - 1)}
      onNext={() => setIndex(index + 1)}
      actions={
        <AccessibleButton
          role="enter"
          aria-pressed={saved}
          intent={saved ? "confirm" : "neutral"}
          onClick={() =>
            setFavorites(saved ? favorites.filter((i) => i !== index) : [...favorites, index])
          }
        >
          {saved ? "Gemerkt" : "Merken"}
        </AccessibleButton>
      }
    >
      <img
        className="min-h-0 w-full flex-1 object-cover"
        alt={photo.title}
        src={`/photos/${photo.image}.jpg`}
      />
    </StandardFlow>
  );
}
