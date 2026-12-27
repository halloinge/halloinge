import { z } from 'zod';

const programmes = {
  tagesschau: { channel: 'ARD', topic: 'tagesschau', duration: 600, title: /^tagesschau 20:00 Uhr/i },
  kompakt: { channel: 'ARD', topic: 'tagesschau in 100 Sekunden', duration: 60, title: /^tagesschau/i },
  journal: { channel: 'ZDF', topic: 'heute journal', duration: 600, title: /^heute journal vom/i },
  update: { channel: 'ZDF', topic: 'heute journal update', duration: 240, title: /^heute journal update vom/i },
} as const;

const channel = z.enum(['ARD', 'ZDF', 'ZDFneo', 'ZDFinfo', 'BR', 'NDR', 'MDR', 'WDR', 'SWR', 'RBB', 'HR', 'SR', 'Radio Bremen', 'KiKA', '3Sat', 'PHOENIX', 'ONE', 'ARD-alpha']);
const topic = z.string().trim().min(1).max(140).regex(/^[^\p{Cc}]+$/u);
const selection = z.object({ channel, topic });
const series = selection.extend({ id: z.string().uuid() }).strict();
export const searchBody = z.object({
  q: topic.min(2).max(80), offset: z.number().int().min(0).max(9900).default(0),
}).strict();
export const seriesResults = z.object({
  series: z.array(selection.extend({ title: z.string() })), more: z.boolean(),
});

export const tvSettings = z.object({
  series: z.array(series).max(8).refine(items =>
    new Set(items.map(item => item.id)).size === items.length &&
    new Set(items.map(item => item.channel + ':' + item.topic.toLowerCase())).size === items.length).optional(),
  favorites: z.array(z.enum(['ard', 'zdf', 'tagesschau', 'kompakt', 'journal', 'update']))
    .max(6).refine(ids => new Set(ids).size === ids.length),
  links: z.array(z.object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(40),
    // Only the device's media element contacts these URLs. Never fetch a user URL on the server.
    url: z.string().trim().url().max(800).refine(value => {
      try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.port && !url.search && !url.hash && !url.username && !url.password &&
          /^[a-z\d.-]+\.[a-z]{2,}$/i.test(url.hostname) && !/\.(local|internal|localhost)$/i.test(url.hostname) &&
          /\.(mp4|webm)$/i.test(url.pathname);
      } catch { return false; }
    }),
  }).strict()).max(6).refine(items => new Set(items.map(item => item.id)).size === items.length),
}).strict().refine(value => !value.series?.some(item => value.links.some(link => link.id === item.id)));

type Programme = keyof typeof programmes;
type Edition = { id: Programme; title: string; url: string };
export function latestEdition(id: Programme, response: unknown, now: number): Edition | null {
  const criteria = programmes[id];
  const result = z.object({ result: z.object({ results: z.array(z.unknown()).max(100) }) }).safeParse(response);
  if (!result.success) return null;
  let latest: Edition | null = null;
  let time = 0;
  for (const value of result.data.result.results) {
    const row = z.object({ channel: z.string(), topic: z.string(), title: z.string().max(180),
      timestamp: z.number(), duration: z.number(), url_video: z.string().url().max(1024) }).safeParse(value);
    if (!row.success) continue;
    const item = row.data;
    const url = new URL(item.url_video);
    const host = criteria.channel === 'ARD' ? 'tagesschau-progressive.ard-mcdn.de' : 'nrodlzdf-a.akamaihd.net';
    if (item.channel !== criteria.channel || item.topic.toLowerCase() !== criteria.topic.toLowerCase() ||
      !criteria.title.test(item.title) || /Gebärdensprache|Audiodeskription/i.test(item.title) || item.duration < criteria.duration ||
      item.timestamp <= time || item.timestamp * 1000 > now || url.protocol !== 'https:' ||
      url.host !== host || url.username || url.password || !url.pathname.endsWith('.mp4')) continue;
    time = item.timestamp;
    latest = { id, title: item.title, url: url.href };
  }
  return latest;
}

// Cache by fixed programme ID, independently of any profile or patient.
const cache = new Map<Programme, { expires: number; pending: Promise<Edition | null> }>();
function episode(id: Programme) {
  const previous = cache.get(id);
  if (previous && previous.expires > Date.now()) return previous.pending;
  const { channel, topic } = programmes[id];
  const pending = fetch('https://mediathekviewweb.de/api/query', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      queries: [{ fields: ['channel'], query: channel }, { fields: ['topic'], query: topic }],
      sortBy: 'timestamp', sortOrder: 'desc', future: false, offset: 0, size: 60,
    }),
  }).then(async response => {
    if (!response.ok) return null;
    return latestEdition(id, await response.json(), Date.now());
  }).catch(() => null);
  cache.set(id, { expires: Date.now() + 900000, pending });
  return pending;
}

// Free text is sent only to the catalogue. Never fetch media URLs here.
const catalogueItem = selection.extend({
  title: z.string().trim().min(1).max(180), timestamp: z.number().positive(),
  url_video: z.string().url().max(1024),
});
export function validCatalogueUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      !url.hash && url.pathname.endsWith('.mp4') && (
        /^[a-z0-9-]+\.ard-mcdn\.de$/i.test(url.host) ||
        ['cdn-storage.br.de', 'nrodlzdf-a.akamaihd.net', 'tvdlzdf-a.akamaihd.net',
          'odmdr-a.akamaihd.net'].includes(url.host));
  } catch { return false; }
}

export function catalogueRows(data: unknown, now: number) {
  const values = z.object({ result: z.object({ results: z.array(z.unknown()).max(100) }) }).parse(data);
  const seen = new Set<string>();
  const series = values.result.results.flatMap(item => {
    const row = catalogueItem.safeParse(item);
    if (!row.success || !validCatalogueUrl(row.data.url_video) || row.data.timestamp * 1000 > now) return [];
    return [row.data];
  }).sort((a, b) => b.timestamp - a.timestamp).filter(row => {
    const key = row.channel + ':' + row.topic.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { series, more: values.result.results.length === 100 };
}

async function catalogue(queries: { fields: string[]; query: string }[], offset: number) {
  const response = await fetch('https://mediathekviewweb.de/api/query', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ queries, offset, sortBy: 'timestamp', sortOrder: 'desc', future: false, size: 100 }),
  });
  if (!response.ok) throw new Error('TV catalogue unavailable');
  return catalogueRows(await response.json(), Date.now());
}

export async function searchSeries({ q, offset }: z.infer<typeof searchBody>) {
  const result = await catalogue([{ fields: ['topic', 'title'], query: q }], offset);
  return { series: result.series.map(({ channel, topic, title }) => ({ channel, topic, title })),
    more: result.more && offset < 9900 };
}

type Series = z.infer<typeof series>;
type Row = z.infer<typeof catalogueItem>;
const seriesCache = new Map<string, { expires: number; pending: Promise<Row | undefined> }>();
async function lookup(item: Series) {
  const key = item.channel + ':' + item.topic.toLowerCase();
  let hit = seriesCache.get(key);
  if (!hit || hit.expires <= Date.now()) {
    if (seriesCache.size >= 128) seriesCache.delete(seriesCache.keys().next().value!);
    const pending = catalogue([{ fields: ['channel'], query: item.channel },
      { fields: ['topic'], query: item.topic }], 0).then(result =>
      result.series.find(row => row.channel === item.channel && row.topic.toLowerCase() === item.topic.toLowerCase())
    ).catch(() => undefined);
    hit = { expires: Date.now() + 900000, pending };
    seriesCache.set(key, hit);
  }
  const row = await hit.pending;
  return row ? { id: item.id, title: (row.channel + ' · ' + row.topic + ' – ' + row.title).slice(0, 180), url: row.url_video } : null;
}

export async function readTelevision(config: z.infer<typeof tvSettings>) {
  const editions = await Promise.all([
    ...config.favorites.flatMap(id => id === 'ard' || id === 'zdf' ? [] : [episode(id)]),
    ...(config.series || []).map(lookup),
  ]);
  return { ...config, editions: editions.filter(item => item !== null) };
}
