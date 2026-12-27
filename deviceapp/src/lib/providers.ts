import type { DeviceProviderEntry } from "./devicePairing";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
export const DEFAULT_PROVIDER_COLOR = "#238D68";

function text(value: unknown, maximum: number): string {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

export function providersFromSnapshot(value: unknown): DeviceProviderEntry[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  return value.slice(0, 24).flatMap((candidate): DeviceProviderEntry[] => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      return [];
    }
    const entry = candidate as Record<string, unknown>;
    const id = text(entry.id, 36).toLowerCase();
    const name = text(entry.name, 160);
    const category = text(entry.category, 120);
    const rawColor = text(entry.color, 7);
    const color = COLOR_PATTERN.test(rawColor)
      ? rawColor.toUpperCase()
      : DEFAULT_PROVIDER_COLOR;
    const openingHours = text(entry.openingHours, 1000);
    if (!UUID_PATTERN.test(id) || seen.has(id) || !name || !category || !openingHours) {
      return [];
    }
    seen.add(id);
    const address = text(entry.address, 240);
    const notes = text(entry.notes, 500);
    return [
      {
        id,
        name,
        category,
        color,
        openingHours,
        ...(address ? { address } : {}),
        ...(notes ? { notes } : {}),
      },
    ];
  });
}
