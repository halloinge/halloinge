import { logger } from '@internetderdinge/api';
import { normalizeWhitespace } from '../helpers/normalizeWhitespace.js';
import {
  DEFAULT_RADIO_STATIONS,
  LEGACY_RADIO_STATIONS,
  MAX_CONFIGURED_RADIO_STATIONS,
  type ConfiguredRadioStation,
  isSupportedRadioStationId,
} from './radioStations.js';

const RADIO_BROWSER_ORIGIN = 'https://de1.api.radio-browser.info';
const RADIO_BROWSER_USER_AGENT = 'AvatarMediKi/1.0';
const DEFAULT_COUNTRY_CODE = 'DE';
const MAX_CATALOG_RESULTS = 48;

type RadioBrowserStation = {
  stationuuid?: unknown;
  name?: unknown;
  url_resolved?: unknown;
  favicon?: unknown;
  tags?: unknown;
  country?: unknown;
  countrycode?: unknown;
  state?: unknown;
  lastcheckok?: unknown;
};

export type RadioCatalogResult = {
  location: string | null;
  local: ConfiguredRadioStation[];
  stations: ConfiguredRadioStation[];
  fallback: boolean;
};

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return normalizeWhitespace(value).slice(0, maxLength);
}

function httpsUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    return url.toString().slice(0, 2048);
  } catch {
    return '';
  }
}

function stationDescription({ tags, state, country }: { tags: string[]; state: string; country: string }) {
  if (tags.length) return tags.slice(0, 3).join(' · ');
  return [state, country].filter(Boolean).join(' · ') || 'Live-Radio';
}

export function radioBrowserStation(value: RadioBrowserStation): ConfiguredRadioStation | null {
  const id = cleanText(value.stationuuid, 64);
  const name = cleanText(value.name, 240);
  const streamUrl = httpsUrl(value.url_resolved);
  if (
    !isSupportedRadioStationId(id) ||
    !name ||
    name.length > 100 ||
    !streamUrl ||
    Number(value.lastcheckok) !== 1
  ) {
    return null;
  }

  const tags = cleanText(value.tags, 320)
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .filter((tag, index, values) => values.indexOf(tag) === index)
    .slice(0, 8);
  const state = cleanText(value.state, 120);
  const country = cleanText(value.country, 80);

  return {
    id,
    name,
    description: stationDescription({ tags, state, country }),
    logoSrc: httpsUrl(value.favicon),
    streamUrl,
    countryCode: cleanText(value.countrycode, 2).toUpperCase(),
    country,
    state,
    tags,
  };
}

function uniqueStations(stations: ConfiguredRadioStation[]): ConfiguredRadioStation[] {
  const ids = new Set<string>();
  return stations.filter((station) => {
    if (ids.has(station.id)) return false;
    ids.add(station.id);
    return true;
  });
}

async function fetchRadioBrowser(
  params: URLSearchParams,
  path = '/json/stations/search'
): Promise<ConfiguredRadioStation[]> {
  const url = new URL(path, RADIO_BROWSER_ORIGIN);
  params.forEach((value, key) => url.searchParams.set(key, value));
  url.searchParams.set('hidebroken', 'true');
  url.searchParams.set('is_https', 'true');
  url.searchParams.set('order', 'clickcount');
  url.searchParams.set('reverse', 'true');

  const response = await fetch(url, {
    headers: {
      accept: 'application/json',
      'user-agent': RADIO_BROWSER_USER_AGENT,
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Radio Browser returned ${response.status}`);
  const body = (await response.json()) as unknown;
  if (!Array.isArray(body)) throw new Error('Radio Browser returned an invalid response');
  return uniqueStations(
    body
      .map((station) => radioBrowserStation(station as RadioBrowserStation))
      .filter((station): station is ConfiguredRadioStation => Boolean(station))
  );
}

function countrySearchParams(limit: number): URLSearchParams {
  return new URLSearchParams({
    countrycode: DEFAULT_COUNTRY_CODE,
    limit: String(Math.min(Math.max(limit, 1), MAX_CATALOG_RESULTS)),
  });
}

export async function getRadioCatalog({
  location,
  query,
  tag,
  limit = 36,
}: {
  location?: unknown;
  query?: unknown;
  tag?: unknown;
  limit?: number;
}): Promise<RadioCatalogResult> {
  const safeLocation = cleanText(location, 80) || null;
  const locationTerms = (safeLocation?.split(',') || [])
    .map((part) => part.replace(/^\d{4,6}\s+/, '').trim())
    .filter((part) => part.length >= 2 && !/^(deutschland|germany)$/i.test(part))
    .filter((part, index, parts) => parts.indexOf(part) === index)
    .slice(0, 3);
  const safeQuery = cleanText(query, 80);
  const safeTag = cleanText(tag, 48);
  const resultLimit = Math.min(Math.max(limit, 1), MAX_CATALOG_RESULTS);

  try {
    if (safeQuery || safeTag) {
      const requests: Promise<ConfiguredRadioStation[]>[] = [];
      if (safeQuery) {
        const nameParams = countrySearchParams(resultLimit);
        nameParams.set('name', safeQuery);
        requests.push(fetchRadioBrowser(nameParams));

        const tagParams = countrySearchParams(resultLimit);
        tagParams.set('tag', safeQuery);
        requests.push(fetchRadioBrowser(tagParams));
      }
      if (safeTag) {
        const tagParams = countrySearchParams(resultLimit);
        tagParams.set('tag', safeTag);
        requests.push(fetchRadioBrowser(tagParams));
      }
      const matches = uniqueStations((await Promise.all(requests)).flat()).slice(0, resultLimit);
      return { location: safeLocation, local: [], stations: matches, fallback: false };
    }

    const popularParams = countrySearchParams(resultLimit);
    const popularRequest = fetchRadioBrowser(popularParams);
    const localRequest = locationTerms.length
      ? Promise.all(
          locationTerms.map((locationTerm) => {
            const params = countrySearchParams(16);
            params.set('name', locationTerm);
            return fetchRadioBrowser(params);
          })
        ).then((results) => uniqueStations(results.flat()).slice(0, 16))
      : Promise.resolve([]);
    const [nearby, popular] = await Promise.all([localRequest, popularRequest]);
    let local = nearby;
    let recommendationLocation = safeLocation;
    if (!local.length && !locationTerms.some((term) => term.toLowerCase() === 'leipzig')) {
      const fallbackLocalParams = countrySearchParams(16);
      fallbackLocalParams.set('name', 'Leipzig');
      local = await fetchRadioBrowser(fallbackLocalParams);
      recommendationLocation = 'Leipzig';
    }
    const localIds = new Set(local.map(({ id }) => id));
    return {
      location: recommendationLocation,
      local,
      stations: popular.filter(({ id }) => !localIds.has(id)).slice(0, resultLimit),
      fallback: false,
    };
  } catch {
    logger.error('Radio Browser catalog request failed');
    return {
      location: safeLocation,
      local: [],
      stations: DEFAULT_RADIO_STATIONS,
      fallback: true,
    };
  }
}

export async function resolveRadioStationIds(ids: string[]): Promise<ConfiguredRadioStation[]> {
  const uniqueIds = ids.filter(
    (id, index) => isSupportedRadioStationId(id) && ids.indexOf(id) === index
  );
  if (!uniqueIds.length || uniqueIds.length > MAX_CONFIGURED_RADIO_STATIONS) return [];

  const legacyById = new Map(LEGACY_RADIO_STATIONS.map((station) => [station.id, station]));
  const apiIds = uniqueIds.filter((id) => !legacyById.has(id));
  let apiStations: ConfiguredRadioStation[] = [];
  if (apiIds.length) {
    const params = new URLSearchParams({
      uuids: apiIds.join(','),
      limit: String(apiIds.length),
    });
    apiStations = await fetchRadioBrowser(params, '/json/stations/byuuid');
  }
  const byId = new Map<string, ConfiguredRadioStation>([
    ...LEGACY_RADIO_STATIONS.map((station) => [station.id, station] as const),
    ...apiStations.map((station) => [station.id, station] as const),
  ]);
  return uniqueIds.flatMap((id) => {
    const station = byId.get(id);
    return station ? [{ ...station, tags: [...station.tags] }] : [];
  });
}
