import { tvLibrary } from "@/lib/tvLibrary";
import { z } from "zod";
import { deviceSettingsApi } from "./deviceSettingsApi";

const text = z.string().min(1);
const time = z.number().int().positive().max(8640000000000000);
const instructions = z.object({
  entries: z
    .array(
      z.object({
        title: text.max(64),
        ingredients: z.array(text.max(80)).max(24).optional(),
        steps: z
          .array(
            z.object({
              text: text.max(260),
              photoId: z
                .string()
                .regex(/^[a-f0-9]{24}$/)
                .optional(),
              audioId: z.string().regex(/^[a-f0-9]{24}$/).optional(),
              minutes: z.number().int().min(1).max(180).optional(),
            }),
          )
          .min(1)
          .max(24),
      }),
    )
    .max(16),
});
export type Instruction = z.infer<typeof instructions>["entries"][number];
const television = z.object({
  tv: tvLibrary.optional(),
  shows: z.array(z.object({ station: text, name: text, title: text, start: time, end: time })),
});
const meals = z.object({
  facility: text.nullable(),
  meals: z.array(z.object({ title: text, date: z.iso.date(), time: time.nullable(), location: text.optional() })),
});
const departures = z.object({
  stop: text.nullable(),
  departures: z.array(
    z.object({
      time,
      planned: time,
      live: z.boolean(),
      platform: z.string().optional(),
      line: text,
      direction: text,
      cancelled: z.boolean(),
    }),
  ),
});

const everydayApi = deviceSettingsApi.injectEndpoints({
  endpoints: (builder) => ({
    getTelevision: builder.query<z.infer<typeof television>, void>({
      query: () => "/everyday/tv-guide",
      transformResponse: (data) => television.parse(data),
      keepUnusedDataFor: 0,
    }),
    getMeals: builder.query<z.infer<typeof meals>, void>({
      query: () => "/everyday/meal-plan",
      transformResponse: (data) => meals.parse(data),
      keepUnusedDataFor: 0,
    }),
    getDepartures: builder.query<z.infer<typeof departures>, void>({
      query: () => "/everyday/departures",
      transformResponse: (data) => departures.parse(data),
      keepUnusedDataFor: 0,
    }),
    getInstructions: builder.query<z.infer<typeof instructions>, "kitchen" | "instructions">({
      query: (feature) => "/everyday/" + feature,
      transformResponse: (data) => instructions.parse(data),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useGetTelevisionQuery, useGetMealsQuery, useGetDeparturesQuery, useGetInstructionsQuery } =
  everydayApi;
