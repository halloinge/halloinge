import type { Detection } from "./detector";
export type Appearance = {
  color: [number, number, number];
  area: number;
  aspectRatio: number;
};
export function appearanceOf(d: Detection): Appearance {
  return {
    color: [...d.color],
    area: d.area,
    aspectRatio:
      d.aspectRatio ?? Math.max(d.rect.w / d.rect.h, d.rect.h / d.rect.w),
  };
}
/** Coarse anomaly signal only, never a pill identity or a reason to restore a lost track. */
export function appearanceChanged(reference: Appearance, observed: Appearance) {
  const color = Math.hypot(
    ...reference.color.map((v, i) => v - observed.color[i])
  );
  const area = observed.area / reference.area;
  return (
    color > 0.3 ||
    area < 0.5 ||
    area > 2 ||
    Math.abs(observed.aspectRatio - reference.aspectRatio) > 1.5
  );
}
export function describeAppearance(appearance: Appearance) {
  const [r, g, b] = appearance.color,
    max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const color =
    max - min < 0.15
      ? max > 0.7
        ? "hell"
        : max < 0.3
          ? "dunkel"
          : "grau"
      : r > g * 1.15 && r > b * 1.15
        ? "rötlich"
        : b > r * 1.15 && b > g * 1.1
          ? "bläulich"
          : r > b * 1.3 && g > b * 1.3
            ? "gelblich"
            : g > r * 1.15 && g > b * 1.15
              ? "grünlich"
              : "mehrfarbig";
  return `${color}, ${appearance.aspectRatio > 1.6 ? "länglich" : "eher rundlich"}`;
}
