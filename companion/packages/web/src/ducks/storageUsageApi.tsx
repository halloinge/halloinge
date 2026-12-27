import { emptySplitApi } from './emptyApi';

export type OrganizationStorageUsage = {
  organization: string;
  usedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  percentUsed: number;
  full: boolean;
};

export const storageUsageApi = emptySplitApi.injectEndpoints({
  endpoints: (builder) => ({
    getOrganizationStorageUsage: builder.query<OrganizationStorageUsage, string>({
      query: (organizationId) => ({
        url: `storage-usage/organizations/${organizationId}`,
        method: 'get',
      }),
      providesTags: (_result, _error, organizationId) => [
        { type: 'storage', id: `organization-storage-${organizationId}` },
      ],
    }),
    updateOrganizationStorageLimit: builder.mutation<
      OrganizationStorageUsage,
      { organizationId: string; limitMegabytes: number }
    >({
      query: ({ organizationId, limitMegabytes }) => ({
        url: `storage-usage/organizations/${organizationId}/limit`,
        method: 'put',
        body: { limitMegabytes },
      }),
      invalidatesTags: (_result, _error, { organizationId }) => [
        { type: 'storage', id: `organization-storage-${organizationId}` },
      ],
    }),
  }),
});

export const {
  useGetOrganizationStorageUsageQuery,
  useUpdateOrganizationStorageLimitMutation,
} = storageUsageApi;
