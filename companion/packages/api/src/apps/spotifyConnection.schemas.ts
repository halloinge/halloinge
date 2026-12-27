import { z } from 'zod';

export const spotifyConnectionStatusSchema = z.object({
  configured: z.boolean(),
  connected: z.boolean(),
  revision: z.string().nullable(),
});
export const spotifyConnectionStartSchema = z.object({ authorizeUrl: z.string().url() });
export const spotifyPlaybackTokenSchema = z.object({ accessToken: z.string().min(1), expiresIn: z.number().positive() });
