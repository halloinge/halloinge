import { afterEach, expect, test, vi } from 'vitest';
vi.mock('@internetderdinge/api', () => ({ catchAsync: (fn: unknown) => fn, ApiError: Error }));
import { searchWeatherLocations, weatherLocationSearchSchema } from '../../src/apps/weatherLocations.js';

afterEach(() => vi.unstubAllGlobals());

test('searches German place names and preserves the weather query format', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [
    { id: 1, name: 'Berlin', admin1: 'Berlin', country: 'Deutschland', country_code: 'DE' },
  ] }) });
  vi.stubGlobal('fetch', fetchMock);
  expect(await searchWeatherLocations('Berlin')).toEqual([{ id: 1, label: 'Berlin, Deutschland', location: 'Berlin,DE' }]);
  const url = fetchMock.mock.calls[0][0] as URL;
  expect(url.searchParams.get('name')).toBe('Berlin');
  expect(url.searchParams.get('language')).toBe('de');
});

test('handles empty results and upstream failures', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  expect(await searchWeatherLocations('Unbekannt')).toEqual([]);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  await expect(searchWeatherLocations('Berlin')).rejects.toThrow('Location search failed');
});

test('bounds search terms', () => {
  expect(weatherLocationSearchSchema.query.safeParse({ q: 'ab' }).success).toBe(false);
  expect(weatherLocationSearchSchema.query.safeParse({ q: 'a'.repeat(161) }).success).toBe(false);
  expect(weatherLocationSearchSchema.query.parse({ q: '  Berlin  ' })).toEqual({ q: 'Berlin' });
});
