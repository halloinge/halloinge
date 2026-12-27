import { apps, type AppId } from "./registry";

const appFeatures = new Map(apps.map(app => [app.id, app.features] as const));

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function createAppSearchIndex<T extends { id: AppId; name: string }>(
  apps: readonly T[],
  additionalFeatures: Partial<Record<AppId, readonly string[]>> = {}
) {
  return apps.map((app) => {
    const labels = [...appFeatures.get(app.id)!, ...(additionalFeatures[app.id] ?? [])];
    const features = labels.map((label) => ({
      label,
      text: normalizeSearch(label),
    }));
    const name = normalizeSearch(app.name);
    return { app, name, features, text: [name, ...features.map(({ text }) => text)].join(" ") };
  });
}

export function searchApps<T extends { id: AppId; name: string }>(
  index: ReturnType<typeof createAppSearchIndex<T>>,
  query: string
): Array<T & { matchedFeatures: string }> {
  const tokens = normalizeSearch(query).split(" ").filter(Boolean);
  return index
    .filter(({ text }) => tokens.every((token) => text.includes(token)))
    .map(({ app, name, features }) => ({
      ...app,
      matchedFeatures: tokens.every((token) => name.includes(token))
        ? ""
        : features
            .filter(({ text }) => tokens.some((token) => text.includes(token)))
            .slice(0, 2)
            .map(({ label }) => label)
            .join(" · "),
    }));
}
