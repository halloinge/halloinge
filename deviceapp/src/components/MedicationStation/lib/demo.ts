import type { StationConfig } from "@/lib/medicationStationSchema";
import { emptyConfig } from "@/lib/medicationStationSchema";
export function demoConfig(): StationConfig {
  return {
    ...emptyConfig(),
    person: "Demonstration",
    medicines: [
      { id: "demo-a", name: "Beispiel A", strength: "10 mg", form: "Tablette" },
    ],
    zones: [
      {
        id: "demo-morning",
        label: "Morgens",
        rect: { x: 0.59, y: 0.3, w: 0.15, h: 0.4 },
      },
      {
        id: "demo-evening",
        label: "Abends",
        rect: { x: 0.77, y: 0.3, w: 0.15, h: 0.4 },
      },
    ],
    doses: [
      { medicineId: "demo-a", zoneId: "demo-morning", units: 1 },
      { medicineId: "demo-a", zoneId: "demo-evening", units: 1 },
    ],
  };
}
/** Synthetic camera frames exercise the real pixel detector and tracker, not scripted detection results. */
export function drawDemo(
  ctx: CanvasRenderingContext2D,
  elapsed: number | null,
  occlude: boolean
) {
  const w = ctx.canvas.width,
    h = ctx.canvas.height;
  ctx.fillStyle = "#a9b9ad";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#9eafa3";
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  // A contrasting tray rim keeps the light test objects observable while crossing it.
  ctx.fillStyle = "#536b5a";
  ctx.fillRect(w * 0.56, h * 0.25, w * 0.39, h * 0.5);
  for (const x of [0.59, 0.77]) {
    ctx.fillStyle = "#cad6cd";
    ctx.fillRect(w * x, h * 0.3, w * 0.15, h * 0.4);
  }
  ctx.font = `${Math.round(w * 0.017)}px sans-serif`;
  ctx.fillStyle = "#354e40";
  ctx.fillText("SIMULATION · KEINE ECHTEN MEDIKAMENTE", w * 0.055, h * 0.11);
  if (elapsed === null) return;
  const pill = (x: number, y: number) => {
    ctx.fillStyle = "#fbfbf2";
    ctx.beginPath();
    ctx.ellipse(x * w, y * h, w * 0.011, h * 0.014, -0.3, 0, 2 * Math.PI);
    ctx.fill();
  };
  if (elapsed >= 1200) {
    const p = Math.max(0, Math.min(1, (elapsed - 4500) / 6000));
    pill(0.22 + 0.445 * p, 0.46);
  }
  if (elapsed >= 13000) {
    const p = Math.max(0, Math.min(1, (elapsed - 17000) / 6500));
    pill(0.24 + 0.6 * p, 0.6 - 0.1 * p);
  }
  if (occlude) {
    ctx.fillStyle = "#815c4c";
    ctx.fillRect(w * 0.1, h * 0.32, w * 0.82, h * 0.3);
  }
}
