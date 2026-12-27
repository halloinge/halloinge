import type { WeatherSnapshot } from "./types";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function safeText(value: unknown, fallback: string | null = null) {
  if (typeof value !== "string") return fallback;
  const text = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return text || fallback;
}

function finiteNumber(value: unknown, minimum: number, maximum: number) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum
    ? value
    : null;
}

function oneDecimal(value: number | null) {
  return value === null ? null : Math.round(value * 10) / 10;
}

/** Converts the weather endpoint payload into a small, non-extensible DTO. */
export function formatWeatherSnapshot(
  rawWeather: unknown,
  fallbackLocation: string,
): WeatherSnapshot | null {
  if (!isRecord(rawWeather)) return null;

  const main = isRecord(rawWeather.main) ? rawWeather.main : {};
  const wind = isRecord(rawWeather.wind) ? rawWeather.wind : {};
  const conditions = Array.isArray(rawWeather.weather) ? rawWeather.weather : [];
  const condition = isRecord(conditions[0]) ? conditions[0] : {};
  const observedUnix = finiteNumber(rawWeather.dt, 0, 10_000_000_000);
  const windMetresPerSecond = finiteNumber(wind.speed, 0, 150);

  return {
    location:
      safeText(rawWeather.name) ||
      safeText(fallbackLocation, "Standardort") ||
      "Standardort",
    observedAt: observedUnix
      ? new Date(observedUnix * 1000).toISOString()
      : null,
    temperatureC: oneDecimal(finiteNumber(main.temp, -100, 100)),
    feelsLikeC: oneDecimal(finiteNumber(main.feels_like, -100, 100)),
    description: safeText(condition.description),
    humidityPercent: oneDecimal(finiteNumber(main.humidity, 0, 100)),
    windKmh: oneDecimal(
      windMetresPerSecond === null ? null : windMetresPerSecond * 3.6,
    ),
  };
}
