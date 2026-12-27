import { emptySplitApi } from "./emptyApi";
import type {
  AppPackage,
  DataPackage,
  GitHubReference,
  GitHubRelease,
} from "components/SettingsApps/components/Marketplace/package";

export type Installation = {
  installationId: string;
  appId: string;
  package: AppPackage;
  enabled: boolean;
  deviceIds: string[];
  source: "catalog" | "private" | "github";
  github?: GitHubReference;
  digest?: string;
  items: Array<{ id: string; title: string; done: boolean; revision: number }>;
};

export type Marketplace = {
  canManage: boolean;
  canManageImages?: boolean;
  catalog: DataPackage[];
  installations: Installation[];
};

export type RunnerImages = { images: string[]; staticImages: string[] };
type ImageChange = { patientId: string; image: string } & (
  | { action: "approve"; github: GitHubReference }
  | { action: "revoke" }
);

export type ListAction =
  | { action: "items.add"; title: string; operationId: string }
  | { action: "items.setDone"; id: string; done: boolean; expectedRevision: number };

export type AppChange =
  | {
      method: "PUT";
      body: { package: DataPackage; deviceIds: string[] } | { github: GitHubReference; deviceIds: string[] };
    }
  | { method: "PATCH"; body: { enabled?: boolean; deviceIds?: string[] } }
  | { method: "DELETE" };

type Target = { patientId: string; appId: string };
const path = (patientId: string) => "marketplace/patients/" + encodeURIComponent(patientId);
const appPath = ({ patientId, appId }: Target) => path(patientId) + "/" + encodeURIComponent(appId);
const tags = (patientId: string) => [{ type: "apps", id: "marketplace-" + patientId }];
const imageTags = [{ type: "apps", id: "runner-images" }];

export const marketplaceApi = emptySplitApi.injectEndpoints({
  endpoints: (builder) => ({
    getMarketplace: builder.query<Marketplace, string>({
      query: (patientId) => ({ url: path(patientId), cache: "no-store" }),
      providesTags: (_result, _error, patientId) => tags(patientId),
      keepUnusedDataFor: 0,
    }),
    getRunnerImages: builder.query<RunnerImages, string>({
      query: (patientId) => ({ url: path(patientId) + "/runner/images", cache: "no-store" }),
      providesTags: imageTags,
      keepUnusedDataFor: 0,
    }),
    changeRunnerImage: builder.mutation<{ ready: true }, ImageChange>({
      query: ({ patientId, action, ...body }) => ({
        url: path(patientId) + "/runner/" + action,
        method: "POST",
        body,
        timeout: 30000,
      }),
      invalidatesTags: imageTags,
    }),
    previewGitHub: builder.mutation<GitHubRelease, { patientId: string; repository: string; tag?: string }>({
      query: ({ patientId, ...body }) => ({
        url: path(patientId) + "/github/preview",
        method: "POST",
        body,
        timeout: 30000,
      }),
    }),
    invokeApp: builder.mutation<
      { result: unknown },
      Target & { installationId: string; digest: string; payload: unknown }
    >({
      query: ({ installationId, digest, payload, ...target }) => ({
        url: appPath(target) + "/invoke",
        method: "POST",
        body: { installationId, digest, payload },
        timeout: 14000,
      }),
      invalidatesTags: (_result, error, { patientId }) =>
        [403, 404, 409].includes(Number(error?.status)) ? tags(patientId) : [],
    }),
    manageInstallation: builder.mutation<void, Target & { change: AppChange }>({
      query: ({ change, ...target }) => ({ url: appPath(target), ...change, timeout: 120000 }),
      invalidatesTags: (_result, _error, { patientId }) => tags(patientId),
    }),
    runListAction: builder.mutation<void, Target & { installationId: string; action: ListAction }>({
      query: ({ action, installationId, ...target }) => ({
        url: appPath(target) + "/actions",
        method: "POST",
        body: { ...action, installationId },
      }),
      invalidatesTags: (_result, _error, { patientId }) => tags(patientId),
    }),
  }),
});
