import { useState } from "react";
import { DeviceShortcuts, PointPicker, Pressable, type DevicePoint } from "@/components/DeviceUI";

export default function MarkPoint() {
  const [mark, setMark] = useState<DevicePoint>();
  const [revision, reset] = useState(0);
  return (
    <div className="grid w-full gap-3 text-center text-xl">
      <DeviceShortcuts back={() => { setMark(undefined); reset(revision + 1); }} />
      <div className="relative h-72 overflow-hidden rounded-panel bg-surface-interactive">
        <Pressable
          type="button"
          className="absolute inset-0 w-full border-0 bg-transparent"
          aria-label="Punkt auf der Fläche setzen"
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            if (event.detail > 0) setMark({
              x: (event.clientX - box.left) / box.width,
              y: (event.clientY - box.top) / box.height,
            });
          }}
        />
        {mark && (
          <span
            className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-fill ring-4 ring-white"
            style={{ left: mark.x * 100 + "%", top: mark.y * 100 + "%" }}
          />
        )}
        <PointPicker key={revision} label="Punkt" onPoint={setMark} />
      </div>
      <p role="status">
        {mark
          ? `Gesetzt bei ${Math.round(mark.x * 100)} % von links und ${Math.round(mark.y * 100)} % von oben.`
          : "Tippen Sie auf die Fläche oder nutzen Sie die Pfeiltasten."}
      </p>
    </div>
  );
}
