import { useState } from "react";
import { Slider } from "ui";

export default function Volume() {
  const [volume, setVolume] = useState(60);
  return (
    <Slider
      labelText="Lautstärke"
      min={0}
      max={100}
      step={5}
      maxLabel=" %"
      value={volume}
      onChange={(event) => setVolume(event.currentTarget.valueAsNumber)}
    />
  );
}
