import { ApiError, catchAsync } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { appsParamsSchema } from './apps.schemas.js';

export const weatherLocationSearchSchema = {
  ...appsParamsSchema,
  query: z.object({ q: z.string().trim().min(3).max(160) }),
};

export async function searchWeatherLocations(query: string) {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, count: '8', language: 'de' }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Location search failed');
  const data = z.object({
    results: z.array(z.object({
      id: z.number(), name: z.string(), country_code: z.string(),
      admin1: z.string().optional(), country: z.string().optional(),
    })).optional(),
  }).parse(await response.json());
  return (data.results || []).map(place => ({
    id: place.id,
    label: [...new Set([place.name, place.admin1, place.country].filter(Boolean))].join(', '),
    // Keep the existing OpenWeather city/country query format used by the device app.
    location: `${place.name},${place.country_code}`,
  }));
}

export const getWeatherLocations = catchAsync(async (req: Request, res: Response) => {
  try {
    res.send({ results: await searchWeatherLocations(String(req.query.q)) });
  } catch {
    throw new ApiError(502, 'Die Ortssuche ist derzeit nicht erreichbar');
  }
});
