import { describe, expect, it } from 'vitest';
import { catalogueRows, latestEdition, searchBody, tvSettings } from '../../src/apps/television.js';

describe('TV sources', () => {
  it('keeps the newest playable episode per series, rejecting untrusted hosts and future dates', () => {
    const item = { channel: 'MDR', topic: 'Garten', title: 'Mai', timestamp: 100,
      url_video: 'https://mdr-progressive.ard-mcdn.de/test.mp4' };
    const results = [item, { ...item, timestamp: 115 }, { ...item, timestamp: 110, title: 'Juni' },
      { ...item, topic: 'Andere', url_video: 'https://mdr.ard-mcdn.de.example.org/test.mp4' }];
    expect(catalogueRows({ result: { results } }, 112000).series).toEqual([{ ...item, timestamp: 110, title: 'Juni' }]);
    expect(searchBody.safeParse({ q: 'a' }).success).toBe(false);
    const series = { id: '00000000-0000-4000-8000-000000000001', topic: 'Garten', channel: 'MDR' };
    expect(tvSettings.safeParse({ favorites: [], links: [], series: [series, series] }).success).toBe(false);
  });

  it('only accepts configured stations and plain HTTPS media links', () => {
    const config = (url: string) => tvSettings.safeParse({ favorites: ['ard'], links: [
      { id: '00000000-0000-4000-8000-000000000001', name: 'Film', url },
    ] }).success;
    expect(config('https://movies.example.org/a.mp4')).toBe(true);
    for (const url of ['http://example.org/a.webm', 'https://localhost/a.mp4', 'https://a@b.de/a.mp4',
      'https://192.168.1.1/c.mp4', 'https://example.org/a.mp4?token=abc', 'https://example.org/foo.html']) {
      expect(config(url)).toBe(false);
    }
    expect(tvSettings.safeParse({ favorites: ['ard','ard'], links: [] }).success).toBe(false);
  });
  it('keeps only the latest published full edition on the matching broadcaster CDN', () => {
    const source = { channel: 'ZDF', topic: 'heute journal', title: 'heute journal vom 1. Mai', duration: 1700,
      url_video: 'https://nrodlzdf-a.akamaihd.net/none/zdf/film.mp4', timestamp: 100 };
    const results = [source, { ...source, timestamp: 101, duration: 8 }, { ...source, timestamp: 111 },
      { ...source, timestamp: 99 }, { ...source, timestamp: 102, url_video: 'https://example.org/fake.mp4' }];
    expect(latestEdition('journal', { result: { results } }, 110000)?.url).toBe(source.url_video);
    expect(latestEdition('tagesschau', { result: { results } }, 110000)).toBeNull();
  });
});
