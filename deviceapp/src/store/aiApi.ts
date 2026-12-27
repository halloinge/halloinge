import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type {
  DetectionAiUsage,
  DetectionEventPayload,
} from "@/lib/backgroundDetection";
import { pairedDeviceHeaders } from "@/lib/devicePairing";

type YoloAnalysisRequest = {
  images: string[];
  detect: "yolo";
};

type YoloDetectionResult = {
  imageIndex: number;
  detections?: any[];
  error?: string;
  [key: string]: any;
};

type YoloAnalysisResponse = {
  analysis: YoloDetectionResult[];
};

type DeepAiDetectType = "intake" | "fall" | "whatDoYouSee";

type DeepAiAnalysisRequest = {
  images: string[];
  detect: DeepAiDetectType;
  frameMetadata?: Array<{
    frameIndex?: number;
    offsetMs?: number;
    capturedAt?: string;
  }>;
  verificationFocus?: "standard" | "contradiction";
};

type DeepAiAnalysisResponse = {
  reason?: string;
  probability?: number;
  tookMedication?: boolean;
  fallDetected?: boolean;
  aiUsage?: DetectionAiUsage;
  [key: string]: any;
};

type LogAiResultRequest = {
  deviceId: string;
  type: string;
  meta: any;
  calendarEntries: string[];
  patient?: string;
  event?: DetectionEventPayload;
};

export const aiApi = createApi({
  reducerPath: "aiApi",
  baseQuery: fetchBaseQuery({
    baseUrl: "/",
    prepareHeaders: (headers) => {
      headers.set("content-type", "application/json");
      return pairedDeviceHeaders(headers);
    },
  }),
  endpoints: (builder) => ({
    analyzeYolo: builder.mutation<YoloAnalysisResponse, YoloAnalysisRequest>({
      query: (body) => ({
        url: "api/yolo",
        method: "POST",
        body,
      }),
    }),
    analyzeVideo: builder.mutation<
      DeepAiAnalysisResponse,
      DeepAiAnalysisRequest
    >({
      query: (body) => ({
        url: "api/analyzevideo",
        method: "POST",
        body,
      }),
    }),
    logAiResult: builder.mutation<void, LogAiResultRequest>({
      query: ({ deviceId, ...body }) => ({
        url: `api/ai/log/${deviceId}`,
        method: "POST",
        body,
      }),
    }),
  }),
});

export const {
  useAnalyzeVideoMutation,
  useAnalyzeYoloMutation,
  useLogAiResultMutation,
} = aiApi;
