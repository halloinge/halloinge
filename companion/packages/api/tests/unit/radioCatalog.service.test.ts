import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRadioCatalog, radioBrowserStation } from '../../src/apps/radioCatalog.service.js';
import { configuredRadioStations } from '../../src/apps/radioStations.js';

const stationId = '960e57c5-0601-11e8-ae97-52543be04c81';

describe('radio catalog sanitization', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('maps a healthy HTTPS Radio Browser station to the device allowlist shape', () => {
    expect(
      radioBrowserStation({
        stationuuid: stationId,
        name: ' Radio Leipzig ',
        url_resolved: 'https://stream.example.org/live.mp3',
        favicon: 'https://stream.example.org/logo.png',
        tags: 'local,pop,local',
        country: 'Germany',
        countrycode: 'de',
        state: 'Sachsen',
        lastcheckok: 1,
      })
    ).toEqual({
      id: stationId,
      name: 'Radio Leipzig',
      description: 'local · pop',
      logoSrc: 'https://stream.example.org/logo.png',
      streamUrl: 'https://stream.example.org/live.mp3',
      countryCode: 'DE',
      country: 'Germany',
      state: 'Sachsen',
      tags: ['local', 'pop'],
    });
  });

  it('rejects broken or mixed-content streams', () => {
    expect(
      radioBrowserStation({
        stationuuid: stationId,
        name: 'Broken',
        url_resolved: 'http://stream.example.org/live.mp3',
        lastcheckok: 1,
      })
    ).toBeNull();
    expect(
      radioBrowserStation({
        stationuuid: stationId,
        name: 'Offline',
        url_resolved: 'https://stream.example.org/live.mp3',
        lastcheckok: 0,
      })
    ).toBeNull();
  });

  it('preserves a stored API station and falls back to legacy stations', () => {
    const apiStation = {
      id: stationId,
      name: 'Radio Leipzig',
      description: 'Lokalradio',
      logoSrc: '',
      streamUrl: 'https://stream.example.org/live.mp3',
      countryCode: 'DE',
      country: 'Germany',
      state: 'Sachsen',
      tags: ['local'],
    };
    expect(configuredRadioStations([apiStation])).toEqual([apiStation]);
    expect(configuredRadioStations(null, ['wdr-2']).map(({ id }) => id)).toEqual(['wdr-2']);
  });

  it('uses the city from a saved postal location for local-first recommendations', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      const isLocal = url.searchParams.get('name') === 'Leipzig';
      return {
        ok: true,
        json: async () => [
          {
            stationuuid: isLocal
              ? '7c24b2c6-ad2c-11e9-88f4-52543be04c81'
              : stationId,
            name: isLocal ? 'Radio Leipzig' : 'Deutschlandfunk',
            url_resolved: isLocal
              ? 'https://stream.example.org/leipzig.mp3'
              : 'https://stream.example.org/dlf.mp3',
            country: 'Germany',
            countrycode: 'DE',
            state: isLocal ? 'Sachsen' : 'Berlin',
            lastcheckok: 1,
          },
        ],
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    const catalog = await getRadioCatalog({
      location: '04109 Leipzig, Deutschland',
      limit: 12,
    });

    expect(catalog.location).toBe('04109 Leipzig, Deutschland');
    expect(catalog.local.map(({ name }) => name)).toEqual(['Radio Leipzig']);
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input));
        return url.searchParams.get('name') === 'Leipzig';
      })
    ).toBe(true);
  });
});
