import { useState } from "react";
import { DeviceShortcuts } from "./DeviceShortcuts";

export type DevicePoint = { x: number; y: number };

export function PointPicker({
  label,
  anchor,
  onPoint,
}: {
  label: string;
  anchor?: DevicePoint;
  onPoint: (point: DevicePoint) => void;
}) {
  const [point, setPoint] = useState<DevicePoint>({ x: 0.5, y: 0.5 });
  const [axis, setAxis] = useState<"x" | "y">("x");
  const move = (step: number) =>
    setPoint((previous) => ({
      ...previous,
      [axis]: Math.max(0, Math.min(100, Math.round(previous[axis] * 100) + step)) / 100,
    }));
  const confirm = () => {
    if (axis === "x") setAxis("y");
    else {
      onPoint(point);
      setAxis("x");
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <DeviceShortcuts previous={() => move(-1)} next={() => move(1)} enter={confirm} />
      <svg
        className="absolute inset-0 size-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {anchor && (
          <line
            x1={anchor.x * 100}
            y1={anchor.y * 100}
            x2={point.x * 100}
            y2={point.y * 100}
            stroke="#246bd4"
            strokeWidth="0.5"
            strokeDasharray="1 1"
          />
        )}
        {[1, 0.45].map((width) => (
          <path
            key={width}
            d={`M0 ${100 * point.y} H100 M${100 * point.x} 0 V100`}
            stroke={width === 1 ? "white" : "#10141c"}
            strokeWidth={width}
          />
        ))}
      </svg>
      <span
        role="status"
        className="absolute left-1/2 w-max max-w-full -translate-x-1/2 rounded-control bg-canvas p-3 text-center text-xl font-bold text-text"
        style={point.y > 0.5 ? { top: 8 } : { bottom: 8 }}
      >
        {label} · {axis === "x" ? "Links / rechts" : "Oben / unten"} ·{" "}
        {Math.round(point[axis] * 100)} % · Auswählen
      </span>
    </div>
  );
}
