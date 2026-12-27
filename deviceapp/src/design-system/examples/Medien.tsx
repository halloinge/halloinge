import { useState } from "react";
import { MediaTransportControls, ScreenTitle } from "@/components/DeviceUI";

export default function Music() {
  const tracks = ["Am See", "Abendlicht", "Fernsicht"];
  const [track, setTrack] = useState(0);
  const [playing, setPlaying] = useState(false);
  return (
    <>
      <ScreenTitle as="h2">{tracks[track]}</ScreenTitle>
      <MediaTransportControls
        ariaLabel="Musik"
        isPlaying={playing}
        onPrevious={() => setTrack(track - 1)}
        previousDisabled={track === 0}
        onNext={() => setTrack(track + 1)}
        nextDisabled={track === tracks.length - 1}
        onToggle={() => setPlaying(!playing)}
      />
      <p role="status">
        {playing ? "Wiedergabe" : "Pause"} · Titel {track + 1} von {tracks.length}
      </p>
    </>
  );
}
