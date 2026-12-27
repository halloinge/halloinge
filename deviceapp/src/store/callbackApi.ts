import { z } from "zod";
import { deviceSettingsApi } from "./deviceSettingsApi";

export const needLabels = {
  callback: "Um Rückruf bitten", drink: "Etwas zu trinken", company: "Gesellschaft", help: "Hilfe im Alltag",
};
export type Need = keyof typeof needLabels;

const callbackStatus = z.object({
  enabled: z.boolean(),
  needsNames: z.array(z.string().trim().min(1).max(160)).optional(),
  need: z.enum(["callback", "drink", "company", "help"]).nullable().optional(),
  names: z.array(z.string().trim().min(1).max(160)),
  requestId: z.string().uuid().nullable(),
  claimedBy: z.string().trim().min(1).max(160).nullable(),
  otherDevice: z.boolean(),
});
type Change = { patientId: string } & ({ action: "request"; need: Need } | { action: "cancel"; requestId: string });

export const callbackApi = deviceSettingsApi.enhanceEndpoints({ addTagTypes: ["Callback"] }).injectEndpoints({
  endpoints: (builder) => ({
    getCallback: builder.query<z.infer<typeof callbackStatus>, string>({
      query: () => ({ url: "/callback", cache: "no-store" }),
      transformResponse: (value) => callbackStatus.parse(value),
      keepUnusedDataFor: 0,
      providesTags: ["Callback"],
    }),
    changeCallback: builder.mutation<void, Change>({
      query: (body) => ({ url: "/callback", method: "POST", body }),
      invalidatesTags: ["Callback"],
    }),
  }),
});
