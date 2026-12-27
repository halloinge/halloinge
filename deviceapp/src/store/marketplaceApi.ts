import { deviceSettingsApi } from "./deviceSettingsApi";
import { deviceInstallations, validMarketplaceId, type AddItem, type DeviceInstallation, type InvokeInput } from "@/apps/marketplace/contract";

export const marketplaceApi = deviceSettingsApi.injectEndpoints({
  endpoints: builder => ({
    marketplace: builder.query<DeviceInstallation[] | null, void>({
      // A failure to verify the current grants must evict the previous list.
      async queryFn(_arg, _api, _options, baseQuery) {
        const response = await baseQuery({ url: "/marketplace", cache: "no-store", timeout: 10_000 });
        if (response.error?.status === 401 || response.error?.status === 403) return { data: [] };
        return { data: response.error ? null : deviceInstallations(response.data) };
      },
      keepUnusedDataFor: 0,
      providesTags: ["Marketplace"],
    }),
    invokeMarketplace: builder.mutation<{ result: unknown }, { appId: string; input: InvokeInput }>({
      query({ appId, input }) {
        if (!validMarketplaceId(appId) || !appId.startsWith("community.")) throw new Error("Invalid app");
        return {
          url: `/marketplace/${encodeURIComponent(appId)}/invoke`,
          method: "POST",
          body: input,
          timeout: 13_000,
        };
      },
      invalidatesTags: (_result, error) =>
        error && [401, 403, 404, 409].includes(Number(error.status)) ? ["Marketplace"] : [],
    }),
    addMarketplaceItem: builder.mutation<void, { appId: string; input: AddItem }>({
      query({ appId, input }) {
        if (!validMarketplaceId(appId)) throw new Error("Invalid app");
        return {
          url: `/marketplace/${encodeURIComponent(appId)}/actions`,
          method: "POST",
          body: input,
          timeout: 10_000,
        };
      },
      invalidatesTags: (_result, error) =>
        !error || error.status === 401 || error.status === 403 || error.status === 404
          ? ["Marketplace"] : [],
    }),
  }),
});

export const { useMarketplaceQuery, useAddMarketplaceItemMutation, useInvokeMarketplaceMutation } = marketplaceApi;
