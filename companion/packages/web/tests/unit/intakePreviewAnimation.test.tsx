// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { fireEvent, screen } from "@testing-library/dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { IntakePreviewImages } from "../../src/components/SettingsApps/components/MedicationIntakeDetection/IntakePreviewGallery";
import type { IntakePreviews } from "../../src/components/SettingsApps/components/MedicationIntakeDetection/intakePreviews";
vi.mock("ducks/appsApi", () => ({ appsApi: {} }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
const previews: IntakePreviews = {
  runId: "run", status: "ready", background: { jpeg: "data:image/jpeg;base64,YWJj", width: 500, height: 300,
    frameCount: 3, durationMs: 1500, firstFrameAt: "2026-10-01T10:00:00Z", lastFrameAt: "2026-10-01T10:00:01.500Z" },
  frames: [0, 500, 1500].map((ms, i) => ({ frameIndex: i, capturedAt: new Date(Date.parse("2026-10-01T10:00:00Z") + ms).toISOString(),
    detections: [], selectedForDeepAi: i !== 1, selectionReason: `Auswahlgrund ${i + 1}`, relevance: 0.5, quality: 0.8 })),
};
beforeEach(() => { vi.useFakeTimers(); const el = document.createElement("div"); document.body.append(el); root = createRoot(el); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.useRealTimers(); });
async function click(name: string) { await act(async () => fireEvent.click(screen.getByRole("button", { name, exact: true }))); }
async function render(data = previews) { await act(async () => root.render(<IntakePreviewImages previews={data} />)); await click("Animation"); }
function position() { return (screen.getByRole("slider") as HTMLInputElement).value; }
async function advance(ms: number) { await act(async () => vi.advanceTimersByTime(ms)); }

test("plays capture intervals, pauses, reaches the end and replays without extra images", async () => {
  await render();
  expect(screen.getAllByRole("img")).toHaveLength(1);
  await advance(2000); expect(position()).toBe("0");
  await click("Abspielen"); await advance(499); expect(position()).toBe("0");
  await advance(1); expect(position()).toBe("1"); expect(screen.getByText("Auswahlgrund 2")).toBeTruthy();
  await click("Pause"); await advance(2000); expect(position()).toBe("1");
  await click("Abspielen"); await advance(1000); expect(position()).toBe("2");
  expect(screen.getByRole("button", { name: "Erneut abspielen" })).toBeTruthy();
  await click("Erneut abspielen"); expect(position()).toBe("0");
});
test("speed and seeking work and manual steps pause playback", async () => {
  await render();
  await act(async () => fireEvent.change(screen.getByLabelText("Geschwindigkeit"), { target: { value: "2" } }));
  await click("Abspielen"); await advance(250); expect(position()).toBe("1");
  await act(async () => fireEvent.change(screen.getByRole("slider"), { target: { value: "0" } }));
  await advance(2000); expect(position()).toBe("0");
  await click("Nächstes Bild"); expect(position()).toBe("1");
  await click("Vorheriges Bild"); expect(position()).toBe("0");
});
test("filter changes reset playback and keep only the selected evidence", async () => {
  await render(); await click("Abspielen"); await advance(500);
  await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Nur für DeepAI ausgewählte Bilder" })));
  expect(position()).toBe("0"); expect(screen.getByText("Bild 1 von 2")).toBeTruthy();
  await advance(2000); expect(position()).toBe("0");
  await click("Nächstes Bild"); expect(screen.getByText("Auswahlgrund 3")).toBeTruthy();
});
test("leaving animation or hiding the page stops its timer; single-frame playback stays disabled", async () => {
  await render(); await click("Abspielen");
  Object.defineProperty(document, "hidden", { configurable: true, value: true });
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await advance(1000); expect(position()).toBe("0");
  Reflect.deleteProperty(document, "hidden");
  await click("Abspielen"); await click("Einzelbilder"); await advance(2000); await click("Animation");
  expect(position()).toBe("0");
  await act(async () => root.render(<IntakePreviewImages previews={{ ...previews, frames: previews.frames.slice(0, 1) }} />));
  expect((screen.getByRole("button", { name: "Abspielen" }) as HTMLButtonElement).disabled).toBe(true);
});

test("shows real detail overlays only on processed frames and filters animation accordingly", async () => {
  const details = { version: 1 as const, status: "ready" as const,
    hands: [{ side: "left" as const, points: Array.from({ length: 21 }, (_, i) => ({ x: i + 100, y: 50 })) }],
    faces: [{ contours: [{ kind: "lips" as const, points: [{ x: 100, y: 40 }, { x: 110, y: 45 }, { x: 100, y: 40 }] }] }] };
  await render({ ...previews, frames: previews.frames.map((f, i) => ({ ...f, mediaPipe: i === 0 ? details
    : { version: 1, status: "skipped", hands: [], faces: [] } })) });
  expect(screen.getByText('Mit MediaPipe erkannte Fingerpunkte')).toBeTruthy();
  expect(screen.getByText('MediaPipe: 1 Hand · 1 Gesicht')).toBeTruthy();
  await click('Nächstes Bild');
  expect(screen.queryByText('Mit MediaPipe erkannte Fingerpunkte')).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Nur Bilder mit Finger- oder Gesichtspunkten' })));
  expect(screen.getByText('Bild 1 von 1')).toBeTruthy();
  expect(screen.getByText('Mit MediaPipe erkannte Fingerpunkte')).toBeTruthy();
});

test("shows each saved camera JPEG and toggles overlays across stills and animation", async () => {
  const data: IntakePreviews = { ...previews, mode: "all-frames", frames: previews.frames.map((frame, i) => ({
    ...frame, image: { jpeg: `data:image/jpeg;base64,frame${i}`, width: 320, height: 192 },
    mediaPipe: { version: 1, status: "ready", hands: [{ side: "left",
      points: Array.from({ length: 21 }, (_, j) => ({ x: j + 100, y: 50 })) }], faces: [] },
  })) };
  await act(async () => root.render(<IntakePreviewImages previews={data} />));
  expect(screen.getAllByRole('img').map(image => image.getAttribute('src')))
    .toEqual(data.frames.map(frame => frame.image!.jpeg));
  expect(screen.getAllByText('Mit MediaPipe erkannte Fingerpunkte')).toHaveLength(3);
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Skelett-Overlay anzeigen' })));
  expect(screen.getAllByRole('img', { name: /ohne Skelett-Overlay/ })).toHaveLength(3);
  expect(screen.getAllByRole('link', { name: 'Bild als JPG herunterladen' })).toHaveLength(3);
  expect(screen.queryByRole('link', { name: 'Hintergrund als JPG' })).toBeNull();
  await click('Animation');
  await click('Nächstes Bild');
  expect(screen.getByRole('img').getAttribute('src')).toBe(data.frames[1].image!.jpeg);
  expect(screen.getAllByRole('img', { name: /ohne Skelett-Overlay/ })).toHaveLength(1);
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: 'Skelett-Overlay anzeigen' })));
  expect(screen.getByText('Mit MediaPipe erkannte Fingerpunkte')).toBeTruthy();
  expect(screen.getByRole('img').nextElementSibling?.getAttribute('viewBox')).toBe('0 0 320 192');
});

test("repeatedly toggles YOLO bodies with wrist markers in stills and animation", async () => {
  const data: IntakePreviews = { ...previews, frames: previews.frames.map(frame => ({
    ...frame, detections: [{ keypoints: Array.from({ length: 17 }, (_, i) => ({
      x: 100 + i * 5, y: 40 + i * 8, confidence: 0.9,
    })) }],
  })) };
  await act(async () => root.render(<IntakePreviewImages previews={data} />));
  for (const view of ["Einzelbilder", "Animation"]) {
    await click(view);
    const photo = screen.getAllByRole("img", { name: /^Bild/ })[0];
    const label = screen.getByText("Skelett-Overlay anzeigen");
    for (let i = 0; i < 3; i++) {
      expect(photo.parentElement!.querySelector("svg path")).not.toBeNull();
      await act(async () => fireEvent.click(label));
      expect(photo.parentElement!.querySelector("svg")).toBeNull();
      expect(screen.getAllByRole("img", { name: /ohne Skelett-Overlay/ })[0]).toBe(photo);
      await act(async () => fireEvent.click(label));
      expect(photo.parentElement!.querySelector("svg path")).not.toBeNull();
    }
  }
});

test("toggling the overlay during playback preserves position and timing", async () => {
  await render();
  await click("Abspielen");
  await advance(250);
  await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Skelett-Overlay anzeigen" })));
  expect(position()).toBe("0");
  await advance(250);
  expect(position()).toBe("1");
  expect(screen.getByRole("img", { name: /Bild 2:.*ohne Skelett-Overlay/ })).toBeTruthy();
  await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: "Skelett-Overlay anzeigen" })));
  expect(position()).toBe("1");
  await advance(1000);
  expect(position()).toBe("2");
  expect(screen.getByRole("img", { name: /Bild 3:.*mit Skelett-Overlay/ })).toBeTruthy();
});

test("clicking a label controls its own gallery when two reports share a run", async () => {
  await act(async () => root.render(<>
    <IntakePreviewImages previews={previews} />
    <IntakePreviewImages previews={previews} />
  </>));
  const labels = screen.getAllByText("Skelett-Overlay anzeigen");
  await act(async () => fireEvent.click(labels[1]));
  const inputs = screen.getAllByRole("checkbox", { name: "Skelett-Overlay anzeigen" }) as HTMLInputElement[];
  expect(inputs.map(input => input.checked)).toEqual([true, false]);
  expect(screen.getAllByRole("img", { name: /ohne Skelett-Overlay/ })).toHaveLength(previews.frames.length);
});
