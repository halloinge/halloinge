import { describe, expect, it, vi } from 'vitest';
import { logger } from '@internetderdinge/api';
import { addressIsPublic, extractArticle, getNews, parseNewsFeed } from '../../src/apps/newsFeed.service.js';
import {
  NEWS_SOURCES,
  configuredCustomNewsSources,
  configuredNewsSourceIds,
} from '../../src/apps/newsSources.js';

describe('RSS news feeds', () => {
  it('offers national and regional sources for Saxony and Saxony-Anhalt', () => {
    expect(NEWS_SOURCES.map(({ id }) => id)).toEqual([
      'tagesschau',
      'deutschlandfunk',
      'nachrichtenleicht',
      'mdr-aktuell',
      'mdr-sachsen',
      'mdr-sachsen-anhalt',
      'br24',
    ]);
  });

  it('keeps configured sources unique and falls back to patient-friendly defaults', () => {
    expect(configuredNewsSourceIds(['br24', 'br24', 'unknown', 'tagesschau'])).toEqual([
      'br24',
      'tagesschau',
    ]);
    expect(configuredNewsSourceIds([])).toEqual([
      'tagesschau',
      'nachrichtenleicht',
      'mdr-sachsen',
      'mdr-sachsen-anhalt',
    ]);
  });

  it('turns allowed RSS items into plain, bounded article text', () => {
    const source = NEWS_SOURCES.find(({ id }) => id === 'tagesschau')!;
    const articles = parseNewsFeed(
      `<?xml version="1.0"?><rss><channel><item>
        <title>Eine &amp; sichere Meldung</title>
        <link>https://www.tagesschau.de/inland/beispiel-100.html</link>
        <description><![CDATA[<p>Das ist <strong>wichtiger</strong> Text.<script>alert(1)</script></p>]]></description>
        <pubDate>Fri, 04 Sep 2026 12:00:00 +0200</pubDate>
      </item></channel></rss>`,
      source
    );

    expect(articles).toHaveLength(1);
    expect(articles[0]).toMatchObject({
      sourceId: 'tagesschau',
      title: 'Eine & sichere Meldung',
      summary: 'Das ist wichtiger Text.',
      publishedAt: '2026-09-04T10:00:00.000Z',
      url: 'https://www.tagesschau.de/inland/beispiel-100.html',
    });
  });

  it('reads namespaced RSS fields and ignores an incomplete preceding item', () => {
    const source = NEWS_SOURCES.find(({ id }) => id === 'tagesschau')!;
    const articles = parseNewsFeed(
      `<rss><item><title>Unvollständig</title>
        <item id="2"><TITLE lang="de">Meldung</TITLE>
          <link>https://www.tagesschau.de/inland/beispiel-100.html</link>
          <content:encoded><![CDATA[<p>Text der Meldung.</p>]]></content:encoded>
          <dc:date>2026-09-04T12:00:00+02:00</dc:date>
        </item></rss>`,
      source
    );
    expect(articles).toHaveLength(1);
    expect(articles[0]).toMatchObject({
      title: 'Meldung',
      summary: 'Text der Meldung.',
      publishedAt: '2026-09-04T10:00:00.000Z',
    });
  });

  it('rejects article links outside the source allowlist', () => {
    const source = NEWS_SOURCES.find(({ id }) => id === 'tagesschau')!;
    expect(
      parseNewsFeed(
        '<rss><item><title>Titel</title><link>https://evil.example/news</link><description>Text</description></item></rss>',
        source
      )
    ).toEqual([]);
  });

  it('keeps custom RSS sources selectable but rejects private-network feed addresses', async () => {
    const customSources = configuredCustomNewsSources([
      {
        id: `custom-${'a'.repeat(32)}`,
        name: 'Eigene Quelle',
        feedUrl: 'https://127.0.0.1/private.rss',
        color: '#6D5FB8',
      },
    ]);
    expect(configuredNewsSourceIds([customSources[0].id], customSources)).toEqual([
      customSources[0].id,
    ]);

    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const result = await getNews([customSources[0].id], customSources);
    errorSpy.mockRestore();
    expect(result.articles).toEqual([]);
    expect(result.unavailableSourceIds).toEqual([customSources[0].id]);

    const ipv6Sources = configuredCustomNewsSources([
      {
        id: `custom-${'b'.repeat(32)}`,
        name: 'Interne IPv6-Quelle',
        feedUrl: 'https://[::1]/private.rss',
        color: '#6D5FB8',
      },
    ]);
    const ipv6ErrorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const ipv6Result = await getNews([ipv6Sources[0].id], ipv6Sources);
    ipv6ErrorSpy.mockRestore();
    expect(ipv6Result.unavailableSourceIds).toEqual([ipv6Sources[0].id]);
  });
});


describe('article text and pictures', () => {
  it('preserves full feed paragraphs beyond the old summary limit and reads media pictures', () => {
    const text = 'Ein ausführlicher Absatz. '.repeat(100);
    const result = parseNewsFeed(`<rss><item><title>Titel</title>
      <link>https://www.tagesschau.de/test.html</link><description>Kurzer Einstieg.</description>
      <content:encoded><![CDATA[<p>${text}</p><p>Der letzte Absatz.</p>]]></content:encoded>
      <media:content url="https://images.tagesschau.de/bild.jpg" type="image/jpeg" />
      </item></rss>`, NEWS_SOURCES[0]);
    expect(result[0].content).toEqual([text.trim(), 'Der letzte Absatz.']);
    expect(result[0].imageUrl).toBe('https://images.tagesschau.de/bild.jpg');
    expect(result[0].contentKind).toBe('feed');
  });

  it('extracts structured article text without executing publisher HTML', () => {
    const result = extractArticle(`<script type="application/ld+json">${JSON.stringify({
      '@graph': [{ '@type': 'NewsArticle', articleBody: '<p>Erster Absatz.</p><p>Zweiter Absatz.</p>',
        image: { url: 'https://example.org/photo.jpg' } }]
    })}</script>`);
    expect(result.content).toEqual(['Erster Absatz.', 'Zweiter Absatz.']);
    expect(result.imageUrl).toBe('https://example.org/photo.jpg');
  });

  it('ignores navigation, scripts, and private images in publisher-marked paragraphs', () => {
    const result = extractArticle(`<p>Menü</p><p class="textabsatz">Der Artikel.<script>unsafe()</script></p>
      <meta property="og:image" content="https://127.0.0.1/private.jpg">`);
    expect(result.content).toEqual(['Der Artikel.']);
    expect(result.imageUrl).toBe('');
  });

  it('does not use explicitly paid article metadata', () => {
    expect(extractArticle(`<script type="application/ld+json">${JSON.stringify({
      '@type': 'NewsArticle', articleBody: 'Paid text', isAccessibleForFree: false
    })}</script>`).content).toEqual([]);
  });
});


it('allows public IPv4 while blocking private and mapped private addresses', () => {
  expect(addressIsPublic('23.62.15.117', 4)).toBe(true);
  expect(addressIsPublic('127.0.0.1', 4)).toBe(false);
  expect(addressIsPublic('10.0.0.1', 4)).toBe(false);
  expect(addressIsPublic('::ffff:127.0.0.1', 6)).toBe(false);
  expect(addressIsPublic('::1', 6)).toBe(false);
});


it('keeps the description when encoded content only contains a picture link', () => {
  const articles = parseNewsFeed(`<rss><item><title>Titel</title>
    <link>https://www.tagesschau.de/test.html</link><description>Die eigentliche Meldung.</description>
    <content:encoded><![CDATA[<p><img src="https://example.org/picture.jpg"/>[mehr]</p>]]></content:encoded>
    </item></rss>`, NEWS_SOURCES[0]);
  expect(articles[0].content).toEqual(['Die eigentliche Meldung.']);
  expect(articles[0].contentKind).toBe('summary');
});

it('reads Nachrichtenleicht paragraphs without the glossary or navigation', () => {
  const result = extractArticle(`<p class="article-header-description">Einleitung.</p>
    <div class="article-details-text u-space-bottom-xl">Ein vollständiger Absatz.</div>
    <div class="article-details-text u-space-bottom-xl">Der letzte Absatz.</div>
    <p class="teaser-word-description">Wörterbuch</p>`);
  expect(result.content).toEqual(['Einleitung.', 'Ein vollständiger Absatz.', 'Der letzte Absatz.']);
});
