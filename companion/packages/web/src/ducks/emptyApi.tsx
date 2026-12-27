import { createApi, fetchBaseQuery, retry } from "@reduxjs/toolkit/query/react";
import headersWithSession from "helpers/headersWithSession";
import { buildCompanionBackendUrl } from "helpers/backendBaseUrl";

export type tagTypes =
  | "ai"
  | "storage"
  | "abdas"
  | "accounts"
  | "ais"
  | "calendars"
  | "devices"
  | "devicesNotifications"
  | "fills"
  | "iotDevices"
  | "medications"
  | "messages"
  | "notifications"
  | "organizations"
  | "papers"
  | "payments"
  | "pdf"
  | "stocks"
  | "stores"
  | "tokens"
  | "users"
  | "questions"
  | "apps";

export const tagTypesB = [
  "apps",
  "ai",
  "storage",
  "abdas",
  "ais",
  "accounts",
  "calendars",
  "devices",
  "devicesNotifications",
  "fills",
  // "iotdevice", //TODO: Check if right
  "iotDevices",
  "medications",
  "messages",
  "notifications",
  "organizations",
  "papers",
  "payments",
  "pdf",
  "stocks",
  "stores",
  "tokens",
  "users",
  "questions",
];
// initialize an empty api service that we'll inject endpoints into later as needed

const retryCondition = (error: any, request: any, settings: any) => {
  if (error.status === 409 || error.status === 404 || error.status === 507) {
    return false;
  }
  return settings.attempt < 1;
};

const rawBaseQuery = fetchBaseQuery({
  baseUrl: "",
  prepareHeaders: headersWithSession,
});

const dynamicBaseQuery = (args: any, api: any, extraOptions: any) => {
  const requestArgs = typeof args === "string" ? { url: args } : { ...args };
  requestArgs.url = buildCompanionBackendUrl(requestArgs.url || "");
  return rawBaseQuery(requestArgs, api, extraOptions);
};

export const emptySplitApi = createApi({
  baseQuery: retry(dynamicBaseQuery, { retryCondition }),
  // TODO: Generate types for these tags automatically
  tagTypes: tagTypesB,

  endpoints: () => ({}),
});
