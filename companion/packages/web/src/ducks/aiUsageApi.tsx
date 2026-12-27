import { emptySplitApi } from "./emptyApi";

export type AiUsageTotals = {
  requests: number;
  calls: number;
  phoneNumbers: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  durationSeconds: number;
  estimatedRequests: number;
  costEur: number;
};

export type AiUsagePeriod = AiUsageTotals & {
  reservedCostEur: number;
  limitEur: number | null;
  remainingEur: number | null;
};

export type OrganizationAiUsageSummary = {
  organization: string;
  currency: "EUR";
  timeZone: string;
  period: { day: string; month: string };
  budget: {
    dailyLimitEur: number | null;
    monthlyLimitEur: number | null;
    enforcementEnabled: boolean;
    maxCallMinutes: number;
  };
  today: AiUsagePeriod;
  month: AiUsagePeriod;
  providers: Array<{
    provider: string;
    models: string[];
    today: AiUsageTotals;
    month: AiUsageTotals;
  }>;
  costCalculation: { usdToEurRate: number; note: string };
};

export const aiUsageApi = emptySplitApi.injectEndpoints({
  endpoints: (builder) => ({
    getOrganizationAiUsage: builder.query<OrganizationAiUsageSummary, string>({
      query: (organizationId) => ({
        url: `ai-usage/organizations/${organizationId}`,
        method: "get",
      }),
      providesTags: (_result, _error, organizationId) => [
        { type: "ai", id: `organization-usage-${organizationId}` },
      ],
    }),
    updateOrganizationAiBudget: builder.mutation<
      OrganizationAiUsageSummary,
      {
        organizationId: string;
        dailyLimitEur: number | null;
        monthlyLimitEur: number | null;
        timeZone: string;
        maxCallMinutes: number;
      }
    >({
      query: ({ organizationId, ...body }) => ({
        url: `ai-usage/organizations/${organizationId}/budget`,
        method: "put",
        body,
      }),
      invalidatesTags: (_result, _error, { organizationId }) => [
        { type: "ai", id: `organization-usage-${organizationId}` },
      ],
    }),
  }),
});

export const {
  useGetOrganizationAiUsageQuery,
  useUpdateOrganizationAiBudgetMutation,
} = aiUsageApi;
