import { createHash } from 'node:crypto';

export const MAX_CUSTOM_NEWS_SOURCES = 5;

export type ConfiguredNewsSource = {
  id: string;
  name: string;
  description: string;
  color: string;
};

export type CustomNewsSource = {
  id: string;
  name: string;
  feedUrl: string;
  color: string;
};

export type NewsSourceDefinition = ConfiguredNewsSource & {
  feedUrl: string;
  articleHosts: readonly string[];
  custom: boolean;
};

export const NEWS_SOURCES: readonly NewsSourceDefinition[] = [
  {
    id: 'tagesschau',
    name: 'Tagesschau',
    description: 'Nachrichten aus Deutschland und der Welt',
    color: '#1455A0',
    feedUrl: 'https://www.tagesschau.de/index~rss2.xml',
    articleHosts: ['tagesschau.de', 'www.tagesschau.de'],
    custom: false,
  },
  {
    id: 'deutschlandfunk',
    name: 'Deutschlandfunk',
    description: 'Fortlaufende Nachrichten und Hintergründe',
    color: '#17699A',
    feedUrl: 'https://www.deutschlandfunk.de/nachrichten-100.rss',
    articleHosts: ['deutschlandfunk.de', 'www.deutschlandfunk.de'],
    custom: false,
  },
  {
    id: 'nachrichtenleicht',
    name: 'Nachrichtenleicht',
    description: 'Aktuelles in einfacher Sprache',
    color: '#357A35',
    feedUrl: 'https://www.nachrichtenleicht.de/nachrichten-leicht-startseite-100.rss',
    articleHosts: ['nachrichtenleicht.de', 'www.nachrichtenleicht.de'],
    custom: false,
  },
  {
    id: 'mdr-aktuell',
    name: 'MDR Aktuell',
    description: 'Nachrichten aus Mitteldeutschland und der Welt',
    color: '#D71920',
    feedUrl: 'https://www.mdr.de/nachrichten/index~rss2.xml',
    articleHosts: ['mdr.de', 'www.mdr.de'],
    custom: false,
  },
  {
    id: 'mdr-sachsen',
    name: 'MDR Sachsen',
    description: 'Regionale Nachrichten aus Sachsen',
    color: '#1B6A8F',
    feedUrl: 'https://www.mdr.de/nachrichten/sachsen/index~rss2.xml',
    articleHosts: ['mdr.de', 'www.mdr.de'],
    custom: false,
  },
  {
    id: 'mdr-sachsen-anhalt',
    name: 'MDR Sachsen-Anhalt',
    description: 'Regionale Nachrichten aus Sachsen-Anhalt',
    color: '#8A5A2B',
    feedUrl: 'https://www.mdr.de/nachrichten/sachsen-anhalt/index~rss2.xml',
    articleHosts: ['mdr.de', 'www.mdr.de'],
    custom: false,
  },
  {
    id: 'br24',
    name: 'BR24',
    description: 'Nachrichten aus Bayern, Deutschland und der Welt',
    color: '#C73522',
    feedUrl: 'https://nachrichtenfeeds.br.de/rss/nachrichten/seiten/QXAPkQJ',
    articleHosts: ['br.de', 'www.br.de'],
    custom: false,
  },
];

export const NEWS_SOURCE_IDS = NEWS_SOURCES.map(({ id }) => id) as [string, ...string[]];
export const DEFAULT_NEWS_SOURCE_IDS = [
  'tagesschau',
  'nachrichtenleicht',
  'mdr-sachsen',
  'mdr-sachsen-anhalt',
];
export const MAX_CONFIGURED_NEWS_SOURCES = NEWS_SOURCES.length + MAX_CUSTOM_NEWS_SOURCES;

const CUSTOM_NEWS_SOURCE_ID = /^custom-[a-f\d]{32}$/;

export function isSupportedNewsSourceId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (NEWS_SOURCE_IDS.includes(value) || CUSTOM_NEWS_SOURCE_ID.test(value))
  );
}

export function customNewsSourceId(feedUrl: string): string {
  return `custom-${createHash('sha256').update(feedUrl).digest('hex').slice(0, 32)}`;
}

function normalizedHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function configuredCustomNewsSources(value: unknown): CustomNewsSource[] {
  if (!Array.isArray(value)) return [];
  const configured: CustomNewsSource[] = [];
  const seenUrls = new Set<string>();

  value.forEach((candidate) => {
    const feedUrl = normalizedHttpsUrl(candidate?.feedUrl);
    const name = typeof candidate?.name === 'string' ? candidate.name.trim() : '';
    const color =
      typeof candidate?.color === 'string' && /^#[0-9a-f]{6}$/i.test(candidate.color)
        ? candidate.color.toUpperCase()
        : '#6D5FB8';
    if (!feedUrl || !name || name.length > 160 || seenUrls.has(feedUrl)) return;
    seenUrls.add(feedUrl);
    configured.push({
      id:
        typeof candidate?.id === 'string' && CUSTOM_NEWS_SOURCE_ID.test(candidate.id)
          ? candidate.id
          : customNewsSourceId(feedUrl),
      name,
      feedUrl,
      color,
    });
  });

  return configured.slice(0, MAX_CUSTOM_NEWS_SOURCES);
}

export function configuredNewsSourceIds(value: unknown, customValue?: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_NEWS_SOURCE_IDS];
  const customIds = new Set(configuredCustomNewsSources(customValue).map(({ id }) => id));
  const sourceIds: string[] = [];
  value.forEach((sourceId) => {
    if (
      typeof sourceId !== 'string' ||
      (!NEWS_SOURCE_IDS.includes(sourceId) && !customIds.has(sourceId)) ||
      sourceIds.includes(sourceId)
    ) {
      return;
    }
    sourceIds.push(sourceId);
  });
  return sourceIds.length
    ? sourceIds.slice(0, MAX_CONFIGURED_NEWS_SOURCES)
    : [...DEFAULT_NEWS_SOURCE_IDS];
}

export function publicNewsSource(source: NewsSourceDefinition): ConfiguredNewsSource {
  const { id, name, description, color } = source;
  return { id, name, description, color };
}

function customDefinition(source: CustomNewsSource): NewsSourceDefinition {
  return {
    ...source,
    description: `Eigener RSS-Feed von ${new URL(source.feedUrl).hostname}`,
    articleHosts: [],
    custom: true,
  };
}

export function configuredNewsSourceDefinitions(
  sourceIdsValue: unknown,
  customValue?: unknown
): NewsSourceDefinition[] {
  const customSources = configuredCustomNewsSources(customValue).map(customDefinition);
  const definitions = [...NEWS_SOURCES, ...customSources];
  const sourceIds = configuredNewsSourceIds(sourceIdsValue, customValue);
  return sourceIds.flatMap((sourceId) => {
    const source = definitions.find(({ id }) => id === sourceId);
    return source ? [source] : [];
  });
}

export function configuredNewsSources(
  sourceIdsValue: unknown,
  customValue?: unknown
): ConfiguredNewsSource[] {
  return configuredNewsSourceDefinitions(sourceIdsValue, customValue).map(publicNewsSource);
}
