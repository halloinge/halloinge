import { logger } from '@internetderdinge/api';
import { normalizeWhitespace } from '../helpers/normalizeWhitespace.js';
import { createHash } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns';
import { get as httpsGet } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import {
  configuredNewsSourceDefinitions,
  publicNewsSource,
  type NewsSourceDefinition,
} from './newsSources.js';

const MAX_FEED_BYTES = 2 * 1024 * 1024;
const MAX_ARTICLES_PER_SOURCE = 12;
const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 5_000;

// Node also applies IPv4 rules to IPv4-mapped IPv6; blocking the entire
// ::ffff:0:0/96 subnet would inadvertently reject every public IPv4 host.
const blockedAddresses = new BlockList();
(
  [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
  ] as const
).forEach(([address, prefix]) => blockedAddresses.addSubnet(address, prefix, 'ipv4'));
(
  [
    ['::', 128],
    ['::1', 128],
    ['2001:db8::', 32],
    ['fc00::', 7],
    ['fe80::', 10],
    ['ff00::', 8],
  ] as const
).forEach(([address, prefix]) => blockedAddresses.addSubnet(address, prefix, 'ipv6'));

export type NewsArticle = {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  summary: string;
  content?: string[];
  imageUrl?: string;
  contentKind?: 'article' | 'feed' | 'summary';
  publishedAt: string | null;
  url: string;
};

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    nbsp: ' ',
    quot: '"',
  };
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#x')) {
      const point = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(point) && point >= 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : match;
    }
    if (entity.startsWith('#')) {
      const point = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(point) && point >= 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function cleanText(value: string, maxLength: number): string {
  const decoded = decodeEntities(
    value
      .replace(/^<!\[CDATA\[|\]\]>$/g, '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  );
  return normalizeWhitespace(decoded).slice(0, maxLength);
}

/** Preserve paragraphs as plain text; never send publisher HTML to the device. */
function paragraphs(value: string): string[] {
  return value.replace(/^<!\[CDATA\[|\]\]>$/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(?:p|div|h[1-6]|li)>|<br\s*\/?>/gi, '\n\n')
    .split(/\n\s*\n/).map((part) => cleanText(part, 100_000)).filter(Boolean);
}

function imageUrl(value: string): string {
  const url = safeArticleUrl(value, []);
  if (!url) return '';
  try { assertPublicFeedUrl(new URL(url)); return url; } catch { return ''; }
}

function feedImage(item: string): string {
  const html = decodeEntities(item.replace(/<!\[CDATA\[|\]\]>/g, ''));
  for (const tag of html.match(/<(?:media:content|media:thumbnail|enclosure|img)\b[^>]*>/gi) || []) {
    if (/^<enclosure/i.test(tag) && !/type=["']image\//i.test(tag)) continue;
    if (/type=["'](?:video|audio)\/|medium=["'](?:video|audio)["']/i.test(tag)) continue;
    const url = /(?:url|src)=["']([^"']+)["']/i.exec(tag)?.[1];
    if (url && imageUrl(url)) return imageUrl(url);
  }
  return '';
}

export function extractArticle(html: string): { content: string[]; imageUrl: string } {
  const candidates: Record<string, unknown>[] = [];
  function visit(value: unknown): void {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    candidates.push(record);
    if (record['@graph']) visit(record['@graph']);
  }
  for (const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(script[1])); } catch { /* Invalid publisher metadata. */ }
  }
  const article = candidates.find((candidate) =>
    /Article|NewsArticle|ReportageNewsArticle/.test(String(candidate['@type'])) &&
    typeof candidate.articleBody === 'string');
  if (String(article?.isAccessibleForFree).toLowerCase() === 'false') {
    return { content: [], imageUrl: '' };
  }
  const content = article ? paragraphs(String(article.articleBody)) : [];
  const rawImage = article?.image;
  const firstImage = Array.isArray(rawImage) ? rawImage[0] : rawImage;
  const metadataImage = typeof firstImage === 'string' ? firstImage
    : firstImage && typeof firstImage === 'object' ? String((firstImage as Record<string, unknown>).url || '') : '';
  let picture = imageUrl(metadataImage);
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    if (!picture && /(?:property|name)=["']og:image["']/i.test(tag)) {
      picture = imageUrl(/content=["']([^"']+)["']/i.exec(tag)?.[1] || '');
    }
  }
  // Only publisher-marked article paragraphs; generic page text includes menus and adverts.
  const markedParagraphs: string[] = [];
  for (const match of html.matchAll(/<(p|div)\b[^>]*class=["'][^"']*\b(?:textabsatz|article__paragraph|article-details-text|article-header-description)\b[^"']*["'][^>]*>([\s\S]*?)<\/\1>/gi)) {
    markedParagraphs.push(...paragraphs(match[2]));
  }
  const body = markedParagraphs.join(' ').length >= content.join(' ').length * 0.9 ? markedParagraphs : content;
  return { content: body.join('').length <= 100_000 ? body : [], imageUrl: picture };
}

const feedFields = {
  'title': /<title(?=[\s>])[^<>]*>([\s\S]*?)<\/title>/i,
  'description': /<description(?=[\s>])[^<>]*>([\s\S]*?)<\/description>/i,
  'content:encoded': /<content:encoded(?=[\s>])[^<>]*>([\s\S]*?)<\/content:encoded>/i,
  'link': /<link(?=[\s>])[^<>]*>([\s\S]*?)<\/link>/i,
  'pubDate': /<pubDate(?=[\s>])[^<>]*>([\s\S]*?)<\/pubDate>/i,
  'dc:date': /<dc:date(?=[\s>])[^<>]*>([\s\S]*?)<\/dc:date>/i,
};

function elementText(xml: string, name: keyof typeof feedFields): string {
  return feedFields[name].exec(xml)?.[1] || '';
}

function feedItems(xml: string): string[] {
  const items: string[] = [];
  let start: number | undefined;
  for (const tag of xml.matchAll(/<item(?=[\s>])[^<>]*>|<\/item>/gi)) {
    if (tag[0].startsWith('</')) {
      if (start !== undefined) items.push(xml.slice(start, tag.index));
      start = undefined;
    } else {
      start = tag.index + tag[0].length;
    }
  }
  return items;
}

function safeArticleUrl(value: string, allowedHosts: readonly string[]): string {
  const text = cleanText(value, 2048);
  try {
    const url = new URL(text);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (allowedHosts.length > 0 && !allowedHosts.includes(url.hostname))
    ) {
      return '';
    }
    return url.toString();
  } catch {
    return '';
  }
}

function publishedAt(value: string): string | null {
  const time = Date.parse(cleanText(value, 160));
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function parseNewsFeed(
  xml: string,
  source: NewsSourceDefinition
): NewsArticle[] {
  const itemMatches = feedItems(xml);
  const seen = new Set<string>();

  return itemMatches.flatMap((item): NewsArticle[] => {
    const title = cleanText(elementText(item, 'title'), 240);
    const summary = cleanText(
      elementText(item, 'description') || elementText(item, 'content:encoded'),
      1200
    );
    const fullContent = elementText(item, 'content:encoded');
    const feedContent = paragraphs(fullContent);
    const descriptionContent = paragraphs(elementText(item, 'description'));
    const useFeedContent = feedContent.join(' ').length > descriptionContent.join(' ').length;
    const content = useFeedContent ? feedContent : descriptionContent;
    const url = safeArticleUrl(elementText(item, 'link'), source.articleHosts);
    if (!title || !summary || !url || seen.has(url)) return [];
    seen.add(url);

    return [
      {
        id: createHash('sha256').update(`${source.id}:${url}`).digest('hex').slice(0, 32),
        sourceId: source.id,
        sourceName: source.name,
        title,
        summary,
        content,
        imageUrl: feedImage(item) || undefined,
        contentKind: useFeedContent ? 'feed' : 'summary',
        publishedAt: publishedAt(elementText(item, 'pubDate') || elementText(item, 'dc:date')),
        url,
      },
    ];
  });
}

export function addressIsPublic(address: string, family: number): boolean {
  return !blockedAddresses.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) {
      callback(error, '', 4);
      return;
    }
    const requestedFamily = typeof options.family === 'number' ? options.family : 0;
    const familyAddresses = requestedFamily
      ? addresses.filter(({ family }) => family === requestedFamily)
      : addresses;
    const candidates = familyAddresses.filter(({ address, family }) =>
      addressIsPublic(address, family)
    );
    if (candidates.length !== familyAddresses.length || candidates.length === 0) {
      const blockedError = new Error('RSS host does not resolve exclusively to public addresses') as NodeJS.ErrnoException;
      blockedError.code = 'EACCES';
      callback(blockedError, '', 4);
      return;
    }
    if (options.all) {
      callback(null, candidates);
      return;
    }
    callback(null, candidates[0].address, candidates[0].family);
  });
};

function assertPublicFeedUrl(value: URL): void {
  if (value.protocol !== 'https:' || value.username || value.password) {
    throw new Error('Custom RSS feeds must use HTTPS without embedded credentials');
  }
  const hostname = value.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home.arpa')
  ) {
    throw new Error('Custom RSS host is not public');
  }
  const addressHostname = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;
  const family = isIP(addressHostname);
  if (family && !addressIsPublic(addressHostname, family)) {
    throw new Error('Custom RSS address is not public');
  }
}

function fetchPublicFeed(urlValue: string, redirectCount = 0, deadline = Date.now() + REQUEST_TIMEOUT_MS, allowedHosts: readonly string[] = []): Promise<string> {
  const url = new URL(urlValue);
  assertPublicFeedUrl(url);
  if (Date.now() >= deadline || (allowedHosts.length && !allowedHosts.includes(url.hostname))) {
    return Promise.reject(new Error('News request outside allowed host or deadline'));
  }

  return new Promise((resolve, reject) => {
    const request = httpsGet(
      url,
      {
        headers: {
          accept: 'text/html, application/rss+xml, application/xml;q=0.9, text/xml;q=0.8',
          'user-agent': 'AvatarMediKi News Reader/1.0',
        },
        lookup: publicLookup,
      },
      (response) => {
        const statusCode = response.statusCode || 0;
        const location = response.headers.location;
        if ([301, 302, 303, 307, 308].includes(statusCode) && location) {
          response.resume();
          if (redirectCount >= MAX_REDIRECTS) {
            reject(new Error('Custom RSS feed redirected too often'));
            return;
          }
          let nextUrl: URL;
          try {
            nextUrl = new URL(location, url);
            assertPublicFeedUrl(nextUrl);
          } catch (error) {
            reject(error);
            return;
          }
          fetchPublicFeed(nextUrl.toString(), redirectCount + 1, deadline, allowedHosts).then(resolve, reject);
          return;
        }
        if (statusCode < 200 || statusCode >= 300) {
          response.resume();
          reject(new Error(`News feed returned ${statusCode}`));
          return;
        }
        const contentLength = Number(response.headers['content-length'] || 0);
        if (contentLength > MAX_FEED_BYTES) {
          response.resume();
          reject(new Error('News feed is too large'));
          return;
        }

        const chunks: Buffer[] = [];
        let receivedBytes = 0;
        response.on('data', (chunk: Buffer) => {
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_FEED_BYTES) {
            response.destroy(new Error('News feed is too large'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        response.on('error', reject);
      }
    );
    const timeout = setTimeout(
      () => request.destroy(new Error('News feed timed out')),
      Math.max(1, deadline - Date.now())
    );
    request.on('close', () => clearTimeout(timeout));
    request.on('error', reject);
  });
}

async function fetchSource(source: NewsSourceDefinition): Promise<NewsArticle[]> {
  if (source.custom) {
    const xml = await fetchPublicFeed(source.feedUrl);
    return parseNewsFeed(xml, source).slice(0, MAX_ARTICLES_PER_SOURCE);
  }
  const response = await fetch(source.feedUrl, {
    headers: { accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`News feed returned ${response.status}`);
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > MAX_FEED_BYTES) throw new Error('News feed is too large');
  const xml = await response.text();
  if (Buffer.byteLength(xml, 'utf8') > MAX_FEED_BYTES) throw new Error('News feed is too large');
  return parseNewsFeed(xml, source).slice(0, MAX_ARTICLES_PER_SOURCE);
}

const articleCache = new Map<string, { expires: number; result: Promise<ReturnType<typeof extractArticle>> }>();

async function enrichArticle(article: NewsArticle, sources: NewsSourceDefinition[]): Promise<NewsArticle> {
  const source = sources.find(({ id }) => id === article.sourceId);
  // Custom sources deliver their full feed content without fetching arbitrary article destinations.
  if (!source || source.custom) return article;
  let cached = articleCache.get(article.url);
  if (!cached || cached.expires <= Date.now()) {
    const result = fetchPublicFeed(article.url, 0, Date.now() + 3_000, source.articleHosts)
      .then(extractArticle).catch(() => ({ content: [], imageUrl: '' }));
    cached = { expires: Date.now() + 15 * 60_000, result };
    articleCache.delete(article.url);
    articleCache.set(article.url, cached);
    if (articleCache.size > 128) articleCache.delete(articleCache.keys().next().value!);
  }
  const extracted = await cached.result;
  const longer = extracted.content.join(' ').length > (article.content || [article.summary]).join(' ').length;
  return { ...article, imageUrl: article.imageUrl || extracted.imageUrl || undefined,
    ...(longer ? { content: extracted.content, contentKind: 'article' as const } : {}) };
}

export async function getNews(sourceIds: unknown, customSources?: unknown) {
  const sources = configuredNewsSourceDefinitions(sourceIds, customSources);
  const results = await Promise.allSettled(sources.map(fetchSource));
  const unavailableSourceIds: string[] = [];
  const articles = results.flatMap((result, index) => {
    if (result.status === 'fulfilled') return result.value;
    unavailableSourceIds.push(sources[index].id);
    logger.error('News feed request failed');
    return [];
  });

  articles.sort((left, right) => {
    const leftTime = left.publishedAt ? Date.parse(left.publishedAt) : 0;
    const rightTime = right.publishedAt ? Date.parse(right.publishedAt) : 0;
    return rightTime - leftTime;
  });

  return {
    updatedAt: new Date().toISOString(),
    sources: sources.map(publicNewsSource),
    articles: await Promise.all(articles.slice(0, 24).map((article) => enrichArticle(article, sources))),
    unavailableSourceIds,
  };
}
