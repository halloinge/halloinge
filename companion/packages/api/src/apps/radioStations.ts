import { normalizeWhitespace } from '../helpers/normalizeWhitespace.js';

export const MAX_CONFIGURED_RADIO_STATIONS = 24;

export type ConfiguredRadioStation = {
  id: string;
  name: string;
  description: string;
  logoSrc: string;
  streamUrl: string;
  countryCode: string;
  country: string;
  state: string;
  tags: string[];
};

export const LEGACY_RADIO_STATIONS: readonly ConfiguredRadioStation[] = [
  {
    id: 'deutschlandfunk',
    name: 'Deutschlandfunk',
    description: 'Nachrichten und Wissen',
    logoSrc: '/radio-stations/deutschlandfunk.png',
    streamUrl: 'https://st01.sslstream.dlf.de/dlf/01/128/mp3/stream.mp3?aggregator=web',
    countryCode: 'DE',
    country: 'Deutschland',
    state: '',
    tags: ['Nachrichten', 'Wissen'],
  },
  {
    id: 'deutschlandfunk-kultur',
    name: 'DLF Kultur',
    description: 'Kultur und Musik',
    logoSrc: '/radio-stations/deutschlandfunk-kultur.png',
    streamUrl: 'https://st02.sslstream.dlf.de/dlf/02/128/mp3/stream.mp3?aggregator=web',
    countryCode: 'DE',
    country: 'Deutschland',
    state: '',
    tags: ['Kultur', 'Musik'],
  },
  {
    id: 'wdr-2',
    name: 'WDR 2',
    description: 'Musik und Region',
    logoSrc: '/radio-stations/wdr-2.png',
    streamUrl: 'https://wdr-wdr2-rheinland.icecastssl.wdr.de/wdr/wdr2/rheinland/mp3/128/stream.mp3',
    countryCode: 'DE',
    country: 'Deutschland',
    state: 'Nordrhein-Westfalen',
    tags: ['Musik', 'Region'],
  },
];

export const RADIO_STATION_IDS = LEGACY_RADIO_STATIONS.map(({ id }) => id) as [string, ...string[]];
export const DEFAULT_RADIO_STATION_IDS = [...RADIO_STATION_IDS];
export const DEFAULT_RADIO_STATIONS = LEGACY_RADIO_STATIONS.map((station) => ({
  ...station,
  tags: [...station.tags],
}));

const RADIO_BROWSER_ID_PATTERN = /^[a-f\d]{8}-[a-f\d]{4}-[1-5][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

export function isSupportedRadioStationId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (RADIO_STATION_IDS.includes(value) || RADIO_BROWSER_ID_PATTERN.test(value))
  );
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return normalizeWhitespace(value).slice(0, maxLength);
}

function safeHttpsUrl(value: unknown, allowLocalPath = false): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (allowLocalPath && /^\/radio-stations\/[a-z0-9._-]+$/i.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    return url.toString().slice(0, 2048);
  } catch {
    return '';
  }
}

export function sanitizeConfiguredRadioStation(value: unknown): ConfiguredRadioStation | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const id = cleanText(record.id, 64);
  const name = cleanText(record.name, 160);
  const streamUrl = safeHttpsUrl(record.streamUrl);
  if (!isSupportedRadioStationId(id) || !name || !streamUrl) return null;

  const tags = Array.isArray(record.tags)
    ? record.tags
        .map((tag) => cleanText(tag, 48))
        .filter(Boolean)
        .filter((tag, index, values) => values.indexOf(tag) === index)
        .slice(0, 8)
    : [];

  return {
    id,
    name,
    description: cleanText(record.description, 240),
    logoSrc: safeHttpsUrl(record.logoSrc, true),
    streamUrl,
    countryCode: cleanText(record.countryCode, 2).toUpperCase(),
    country: cleanText(record.country, 80),
    state: cleanText(record.state, 120),
    tags,
  };
}

export function configuredRadioStationIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_RADIO_STATION_IDS];

  const selectedIds: string[] = [];
  for (const id of value) {
    if (!isSupportedRadioStationId(id) || selectedIds.includes(id)) continue;
    selectedIds.push(id);
    if (selectedIds.length >= MAX_CONFIGURED_RADIO_STATIONS) break;
  }

  return selectedIds.length ? selectedIds : [...DEFAULT_RADIO_STATION_IDS];
}

export function configuredRadioStations(stations: unknown, legacyStationIds?: unknown): ConfiguredRadioStation[] {
  const configured = Array.isArray(stations)
    ? stations
        .map(sanitizeConfiguredRadioStation)
        .filter((station): station is ConfiguredRadioStation => Boolean(station))
        .filter((station, index, values) => values.findIndex(({ id }) => id === station.id) === index)
        .slice(0, MAX_CONFIGURED_RADIO_STATIONS)
    : [];
  if (configured.length) return configured;

  const ids = configuredRadioStationIds(legacyStationIds);
  return ids.flatMap((id) => {
    const station = LEGACY_RADIO_STATIONS.find((candidate) => candidate.id === id);
    return station ? [{ ...station, tags: [...station.tags] }] : [];
  });
}
