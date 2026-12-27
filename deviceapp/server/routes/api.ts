import { patientAnalysisModel } from "../services/analysis-model-settings.js";
import { access, readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "node:path";
import type { Application, Request, Response } from "express";
import { providerKey } from "../services/provider-keys.js";
import { config } from "../config.js";
import {
  asyncHandler,
  HttpError,
  readJsonBody,
  readRequestText,
  streamUpstreamResponse,
} from "../http-utils.js";
import {
  analyzeVideo,
  type DetectType,
  type VerificationFocus,
  type VideoFrameMetadata,
} from "../services/gpt-analyzer.js";
import {
  estimatedImageAnalysisCostEur,
  releaseOrganizationAiBudget,
  reserveOrganizationAiBudget,
  settleOrganizationAiBudget,
} from "../services/companion-ai-budget.js";
import { createRealtimeBudgetTicket } from "../services/realtime-budget-ticket.js";
import {
  connectWifiNetwork,
  isMockWifiNetworkSsid,
  listWifiNetworks,
  MOCK_WIFI_NETWORKS,
} from "../services/network-manager.js";
import {
  deleteRecording,
  generateMedicationEvaluationReport,
  getRecordingMedicationTestDiagnostics,
  getRecording,
  listRecordings,
  medicationEvaluationReportMarkdownPath,
  MAX_DIAGNOSTICS_UPLOAD_BYTES,
  recordingAnnotationPath,
  recordingFileSize,
  recordingMedicationDiagnosticFramePath,
  recordingReadStream,
  recordingScreenshotPath,
  recordingVideoPath,
  RecordingStorageError,
  saveRecordingUpload,
  updateRecordingAnnotation,
  updateRecordingMedicationTest,
} from "../services/test-recording-storage.js";

type ByteRange = { start: number; end: number };
const DEVICE_KEY_PATTERN = /^avmk_[a-f0-9]{64}$/;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function storageError(
  response: Response,
  error: unknown,
  fallback: string
): void {
  if (error instanceof RecordingStorageError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  console.error(fallback, error);
  response.status(500).json({ error: fallback });
}

function developmentOnly(response: Response): boolean {
  if (config.isDevelopment) return true;
  response.status(404).json({ error: "Not found" });
  return false;
}

function requestedRange(header: string, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(requestedEnd) ||
    start < 0 ||
    start >= size ||
    requestedEnd < start
  ) {
    return null;
  }
  return { start, end: Math.min(requestedEnd, size - 1) };
}

async function sendVideo(
  request: Request,
  response: Response,
  headOnly: boolean
): Promise<void> {
  if (!developmentOnly(response)) return;
  try {
    const recording = await getRecording(String(request.params.id));
    const filePath = recordingVideoPath(recording);
    const size = await recordingFileSize(filePath);
    const disposition = Object.hasOwn(request.query, "download")
      ? "attachment"
      : "inline";
    response.set({
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "Content-Disposition": `${disposition}; filename="${recording.fileName}"`,
      "Content-Type": recording.mimeType,
      "X-Content-Type-Options": "nosniff",
    });
    const header = request.get("range");
    if (!header) {
      response.status(200).setHeader("Content-Length", String(size));
      if (headOnly) response.end();
      else recordingReadStream(filePath).pipe(response);
      return;
    }
    const range = requestedRange(header, size);
    if (!range) {
      response.status(416).setHeader("Content-Range", `bytes */${size}`);
      response.end();
      return;
    }
    const length = range.end - range.start + 1;
    response.status(206).set({
      "Content-Length": String(length),
      "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
    });
    if (headOnly) response.end();
    else recordingReadStream(filePath, range).pipe(response);
  } catch (error) {
    storageError(
      response,
      error,
      "Lokale Aufnahme konnte nicht verarbeitet werden."
    );
  }
}

async function sendScreenshot(
  request: Request,
  response: Response,
  headOnly: boolean
): Promise<void> {
  if (!developmentOnly(response)) return;
  try {
    const recording = await getRecording(String(request.params.id));
    const filePath = recordingScreenshotPath(recording);
    const size = await recordingFileSize(filePath);
    const disposition = Object.hasOwn(request.query, "download")
      ? "attachment"
      : "inline";
    response.status(200).set({
      "Cache-Control": "no-store",
      "Content-Disposition": `${disposition}; filename="${recording.screenshotFileName}"`,
      "Content-Length": String(size),
      "Content-Type": recording.screenshotMimeType || "image/jpeg",
      "X-Content-Type-Options": "nosniff",
    });
    if (headOnly) response.end();
    else recordingReadStream(filePath).pipe(response);
  } catch (error) {
    storageError(
      response,
      error,
      "Lokaler Screenshot konnte nicht verarbeitet werden."
    );
  }
}

async function sendRecordingAnnotation(
  request: Request,
  response: Response,
  headOnly: boolean
): Promise<void> {
  if (!developmentOnly(response)) return;
  try {
    const recording = await getRecording(String(request.params.id));
    const filePath = recordingAnnotationPath(recording);
    const size = await recordingFileSize(filePath);
    response.status(200).set({
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="${recording.annotationFileName}"`,
      "Content-Length": String(size),
      "Content-Type": "text/markdown; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    });
    if (headOnly) response.end();
    else recordingReadStream(filePath).pipe(response);
  } catch (error) {
    storageError(
      response,
      error,
      "Lokale Markdown-Annotation konnte nicht verarbeitet werden."
    );
  }
}

async function sendMedicationEvaluationReport(
  response: Response,
  headOnly: boolean
): Promise<void> {
  if (!developmentOnly(response)) return;
  try {
    const report = await generateMedicationEvaluationReport();
    const filePath = medicationEvaluationReportMarkdownPath();
    const size = await recordingFileSize(filePath);
    response.status(200).set({
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="${report.reportFileName}"`,
      "Content-Length": String(size),
      "Content-Type": "text/markdown; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    });
    if (headOnly) response.end();
    else recordingReadStream(filePath).pipe(response);
  } catch (error) {
    storageError(
      response,
      error,
      "Evaluationsbericht konnte nicht erstellt werden."
    );
  }
}

async function sendMedicationDiagnosticFrame(
  request: Request,
  response: Response,
  headOnly: boolean
): Promise<void> {
  if (!developmentOnly(response)) return;
  try {
    const filePath = await recordingMedicationDiagnosticFramePath(
      String(request.params.id),
      String(request.params.frameIndex)
    );
    const size = await recordingFileSize(filePath);
    response.status(200).set({
      "Cache-Control": "no-store",
      "Content-Length": String(size),
      "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff",
    });
    if (headOnly) response.end();
    else recordingReadStream(filePath).pipe(response);
  } catch (error) {
    storageError(response, error, "Diagnoseframe konnte nicht geladen werden.");
  }
}

async function paperlessImagePath(fileName: string): Promise<string> {
  const candidates = [
    path.join(config.clientDistDirectory, fileName),
    path.resolve(process.cwd(), "public", fileName),
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the development public directory next.
    }
  }
  return candidates[0];
}

function localMemoUrl(value: string): boolean {
  try {
    const hostname = new URL(value).hostname;
    return ["localhost", "127.0.0.1", "::1"].includes(hostname);
  } catch {
    return false;
  }
}

async function proxyMemo(request: Request, response: Response): Promise<void> {
  if (!config.memo.apiUrl) {
    response.status(500).json({ error: "MEMO_API_URL is not configured" });
    return;
  }
  const deviceKey = request.get("x-device-key") || "";
  if (!DEVICE_KEY_PATTERN.test(deviceKey)) {
    response.status(401).json({ error: "Invalid device key" });
    return;
  }
  const pathAndQuery = request.originalUrl.replace(/^\/api\/proxy/, "");
  const target = `${config.memo.apiUrl}${pathAndQuery}`;
  const headers = new Headers({
    host: new URL(config.memo.apiUrl).host,
    "x-device-key": deviceKey,
    "accept-encoding": "identity",
  });
  const accept = request.get("accept");
  const contentType = request.get("content-type");
  if (accept) headers.set("accept", accept);
  if (contentType) headers.set("content-type", contentType);
  const method = request.method.toUpperCase();
  const body = ["GET", "HEAD"].includes(method)
    ? undefined
    : (Readable.toWeb(request) as ReadableStream<Uint8Array>);
  const upstream = await fetch(target, {
    method,
    headers,
    body,
    redirect: "error",
    ...(body ? { duplex: "half" } : {}),
  } as RequestInit & { duplex?: "half" });
  await streamUpstreamResponse(upstream, response, method === "HEAD");
}

const exactApiPatterns = [
  /^\/api\/ai\/log\/[^/]+$/,
  /^\/api\/ai\/realtime-session$/,
  /^\/api\/analyzevideo$/,
  /^\/api\/yolo$/,
  /^\/api\/mediapipe$/,
  /^\/api\/weather$/,
  /^\/api\/wifi\/networks$/,
  /^\/api\/wifi\/connect$/,
  /^\/api\/paperlesspaper\/upload-device-image$/,
  /^\/api\/test-recordings$/,
  /^\/api\/test-recordings\/evaluation-report$/,
  /^\/api\/test-recordings\/evaluation-report\/markdown$/,
  /^\/api\/test-recordings\/[^/]+$/,
  /^\/api\/test-recordings\/[^/]+\/screenshot$/,
  /^\/api\/test-recordings\/[^/]+\/annotation$/,
  /^\/api\/test-recordings\/[^/]+\/medication-test$/,
  /^\/api\/test-recordings\/[^/]+\/medication-test\/diagnostics$/,
  /^\/api\/test-recordings\/[^/]+\/medication-test\/frames\/\d+$/,
];

export function registerApiRoutes(app: Application): void {
  app.post(
    "/api/ai/realtime-session",
    asyncHandler(async (request, response) => {
      let requestedModel: unknown;
      try {
        const rawBody = await readRequestText(request, 1_024);
        if (rawBody) {
          const body = JSON.parse(rawBody) as unknown;
          if (!isObject(body)) {
            response.status(400).json({ error: "Invalid payload" });
            return;
          }
          requestedModel = body.model;
        }
      } catch {
        response.status(400).json({ error: "Invalid JSON payload" });
        return;
      }
      const ticket = await createRealtimeBudgetTicket(
        request.get("x-device-key") || "",
        requestedModel,
      );
      response.status(201).setHeader("cache-control", "no-store").json(ticket);
    })
  );

  app.post(
    "/api/ai/log/:deviceId",
    asyncHandler(async (request, response) => {
      let rawBody = await readRequestText(request);
      let body: unknown;
      try {
        body = JSON.parse(rawBody);
      } catch {
        response.status(400).json({ error: "Invalid JSON payload" });
        return;
      }
      if (
        !isObject(body) ||
        typeof body.type !== "string" ||
        !("meta" in body)
      ) {
        response.status(400).json({ error: "Invalid payload" });
        return;
      }
      const deviceId = String(request.params.deviceId);
      const session = response.locals.deviceSession;
      if (session) {
        if ((body.patient && body.patient !== session.patient) ||
            (body.organization && body.organization !== session.organization)) {
          response.status(403).json({ error: "Invalid device assignment" });
          return;
        }
        rawBody = JSON.stringify({ ...body, patient: session.patient, organization: session.organization });
      }
      if (config.memo.apiUrl && !localMemoUrl(config.memo.apiUrl)) {
        if (!config.memo.apiKey) {
          response.status(202).json({ ok: true, persisted: false });
          return;
        }
        try {
          const upstream = await fetch(
            `${config.memo.apiUrl.replace(
              /\/$/,
              ""
            )}/ai/log/${encodeURIComponent(deviceId)}`,
            {
              method: "POST",
              headers: {
                accept: "application/json",
                "content-type": "application/json",
                "x-api-key": config.memo.apiKey,
              },
              body: rawBody,
            }
          );
          await streamUpstreamResponse(upstream, response);
          return;
        } catch (error) {
          console.error("Failed to forward AI log to companion API", error);
          response.status(502).json({ error: "Failed to persist AI log" });
          return;
        }
      }
      console.info("Accepted local AI log", {
        deviceId,
        type: body.type,
        calendarEntries: Array.isArray(body.calendarEntries)
          ? body.calendarEntries.length
          : 0,
      });
      response.status(202).json({ ok: true, persisted: false });
    })
  );

  app.post(
    "/api/analyzevideo",
    asyncHandler(async (request, response) => {
      const serverStartedAt = performance.now();
      try {
        const body = JSON.parse(await readRequestText(request)) as {
          detect?: unknown;
          images?: unknown;
          frameMetadata?: unknown;
          verificationFocus?: unknown;
        };
        const detect = body.detect;
        const images = body.images;
        const frameMetadata = body.frameMetadata;
        const verificationFocus = body.verificationFocus;
        const validDetect = ["intake", "fall", "whatDoYouSee"].includes(
          String(detect)
        );
        const validImages =
          Array.isArray(images) &&
          images.length > 0 &&
          images.length <= 18 &&
          images.every((image) => typeof image === "string");
        const validFrameMetadata =
          frameMetadata === undefined ||
          (Array.isArray(frameMetadata) &&
            frameMetadata.length === (Array.isArray(images) ? images.length : 0) &&
            frameMetadata.every(
              (metadata) => metadata && typeof metadata === "object",
            ));
        const validVerificationFocus =
          verificationFocus === undefined ||
          verificationFocus === "standard" ||
          verificationFocus === "contradiction";
        if (
          !validDetect ||
          !validImages ||
          !validFrameMetadata ||
          !validVerificationFocus
        ) {
          response.status(400).json({ error: "Invalid payload" });
          return;
        }
        const deviceKey = request.get("x-device-key") || "";
        const model = await patientAnalysisModel(deviceKey, "deviceVideo");
        const reservation = await reserveOrganizationAiBudget({
          deviceKey,
          provider: "openai",
          model,
          feature: `video-analysis:${String(detect)}`,
          estimatedCostEur: estimatedImageAnalysisCostEur(images.length, model),
        });
        let result: Record<string, unknown> | undefined;
        try {
          result = await analyzeVideo({
            model,
            detect: detect as DetectType,
            images: images as string[],
            frameMetadata: frameMetadata as VideoFrameMetadata[] | undefined,
            verificationFocus: verificationFocus as
              | VerificationFocus
              | undefined,
          });
        } catch (error) {
          await releaseOrganizationAiBudget({
            deviceKey,
            reservationId: reservation.reservationId,
          }).catch((releaseError) =>
            console.error("Failed to release AI budget reservation", releaseError)
          );
          throw error;
        }
        if (!result) {
          await releaseOrganizationAiBudget({
            deviceKey,
            reservationId: reservation.reservationId,
          }).catch((releaseError) =>
            console.error("Failed to release AI budget reservation", releaseError)
          );
          response.status(500).json({ error: "AI response parsing failed" });
          return;
        }
        const usage = result.aiUsage;
        if (usage && typeof usage === "object" && !Array.isArray(usage)) {
          await settleOrganizationAiBudget({
            deviceKey,
            reservationId: reservation.reservationId,
            usage: usage as Record<string, unknown>,
          }).catch((settlementError) =>
            console.error("Failed to settle organization AI usage", settlementError)
          );
        } else {
          await releaseOrganizationAiBudget({
            deviceKey,
            reservationId: reservation.reservationId,
          }).catch((releaseError) =>
            console.error("Failed to release AI budget reservation", releaseError)
          );
        }
        response.json({
          ...result,
          timing: {
            ...(result.timing as Record<string, number> | undefined),
            serverMs: performance.now() - serverStartedAt,
          },
        });
      } catch (error) {
        console.error("Analyzevideo route error", error);
        if (error instanceof HttpError) {
          response.status(error.status).json({
            error: error.message,
            message: error.message,
            ...(error.status === 429 ? { code: "AI_BUDGET_EXCEEDED" } : {}),
          });
          return;
        }
        response.status(500).json({ error: "Server error" });
      }
    })
  );

  app.post(
    "/api/mediapipe",
    asyncHandler(async (request, response) => {
      let body: { image?: unknown };
      try { body = JSON.parse(await readRequestText(request, 5_500_000)); }
      catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError("Invalid JSON", 400);
      }
      if (typeof body?.image !== "string" || !/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(body.image))
        throw new HttpError("Invalid image", 400);
      if (!config.yoloUrl) throw new HttpError("Detail service unavailable", 503);
      const bytes = Buffer.from(body.image.split(",")[1], "base64");
      if (bytes.length > 4_000_000) throw new HttpError("Image too large", 413);
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(bytes)]), "frame.jpg");
      try {
        const upstream = await fetch(`${config.yoloUrl}/mediapipe/detect`, {
          method: "POST", body: form, signal: AbortSignal.timeout(13_000),
        });
        if (!upstream.ok) throw new Error("Detail service unavailable");
        response.set("Cache-Control", "no-store").json(await upstream.json());
      } catch {
        response.status(503).json({ error: "Hand and face details unavailable" });
      }
    })
  );

  app.post(
    "/api/yolo",
    asyncHandler(async (request, response) => {
      const serverStartedAt = performance.now();
      let upstreamMs = 0;
      const rawBody = await readRequestText(request);
      let body: { images?: unknown };
      try {
        body = JSON.parse(rawBody) as { images?: unknown };
      } catch {
        response.status(400).json({
          error: "Invalid JSON",
          details: {
            contentType: request.get("content-type") || null,
            contentLength: request.get("content-length") || null,
            rawLength: rawBody.length,
          },
        });
        return;
      }
      if (!config.yoloUrl) {
        response.status(500).json({ error: "YOLO_URL is not configured" });
        return;
      }
      if (!Array.isArray(body.images)) {
        response.status(400).json({ error: "Invalid payload" });
        return;
      }
      const results: Array<Record<string, unknown>> = [];
      for (const [index, image] of body.images.entries()) {
        const [, encoded] = (image as string).split(",");
        const bytes = Buffer.from(encoded, "base64");
        const form = new FormData();
        form.append(
          "file",
          new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }),
          `frame-${index}.jpg`
        );
        const upstreamStartedAt = performance.now();
        try {
          const upstream = await fetch(`${config.yoloUrl}/yolo/detect`, {
            method: "POST",
            body: form,
          });
          if (!upstream.ok) throw new Error(`status ${upstream.status}`);
          const data = (await upstream.json()) as Record<string, unknown>;
          results.push({ imageIndex: index, ...data });
        } catch (error) {
          results.push({
            imageIndex: index,
            error: error instanceof Error ? error.message : "Unknown",
          });
        } finally {
          upstreamMs += performance.now() - upstreamStartedAt;
        }
      }
      const timing: Record<string, number> = {
        serverMs: performance.now() - serverStartedAt,
        upstreamMs,
        failedFrames: results.filter((result) => result.error).length,
        measuredFrames: results.filter((result) => result.timing).length,
      };
      for (const key of [
        "inferenceMs",
        "preprocessMs",
        "postprocessMs",
        "decodeMs",
      ]) {
        const values = results
          .map(
            (result) =>
              (result.timing as Record<string, unknown> | undefined)?.[key]
          )
          .filter(
            (value): value is number =>
              typeof value === "number" && Number.isFinite(value) && value >= 0
          );
        if (values.length)
          timing[key] = values.reduce((sum, value) => sum + value, 0);
      }
      response.json({ analysis: results, timing });
    })
  );

  app.get(
    "/api/weather",
    asyncHandler(async (request, response) => {
      const location = asString(request.query.location);
      const language = asString(request.query.language) || "en";
      const kind = asString(request.query.kind) || "default";
      if (!location) {
        response.status(400).json({ error: "Please provide a location" });
        return;
      }
      const apiKey = await providerKey("openweathermap");
      if (!apiKey) {
        response
          .status(500)
          .json({ error: "Server error: API key not configured" });
        return;
      }
      const endpoint = kind === "forecast" ? "forecast" : "weather";
      const url = `https://api.openweathermap.org/data/2.5/${endpoint}?q=${encodeURIComponent(
        location
      )}&appid=${encodeURIComponent(apiKey)}&units=metric&lang=${encodeURIComponent(language)}`;
      try {
        const upstream = await fetch(url, { redirect: "error" });
        const data = (await upstream.json()) as Record<string, unknown>;
        if (!upstream.ok) {
          response.status(upstream.status).json({ error: "Weather service unavailable" });
          return;
        }
        response.json(data);
      } catch {
        console.error("Error fetching weather data");
        response
          .status(500)
          .json({ error: "Server error: unable to fetch weather data" });
      }
    })
  );

  app.get(
    "/api/wifi/networks",
    asyncHandler(async (_request, response) => {
      response.setHeader("cache-control", "no-store");
      if (!config.wifiControlEnabled) {
        response.status(503).json({ error: "Wi-Fi control is not enabled" });
        return;
      }
      try {
        const networks = await listWifiNetworks();
        if (!config.isProduction && networks.length === 0) {
          response.json({ networks: MOCK_WIFI_NETWORKS, mock: true });
          return;
        }
        response.json({ networks });
      } catch (error) {
        if (!config.isProduction) {
          response.json({ networks: MOCK_WIFI_NETWORKS, mock: true });
          return;
        }
        response.status(503).json({
          error: "NetworkManager scan failed",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })
  );

  app.post(
    "/api/wifi/connect",
    asyncHandler(async (request, response) => {
      if (!config.wifiControlEnabled) {
        response.status(503).json({ error: "Wi-Fi control is not enabled" });
        return;
      }
      let body: Record<string, unknown> = {};
      try {
        const parsed = await readJsonBody(request);
        if (isObject(parsed)) body = parsed;
      } catch {
        body = {};
      }
      const ssid = asString(body.ssid).trim();
      if (!ssid) {
        response.status(400).json({ error: "SSID is required" });
        return;
      }
      try {
        await connectWifiNetwork({
          ssid,
          identity: asString(body.identity).trim(),
          passphrase: asString(body.passphrase),
          security: asString(body.security),
        });
        response.json({ ok: true });
      } catch (error) {
        if (!config.isProduction && isMockWifiNetworkSsid(ssid)) {
          response.json({ ok: true, mock: true });
          return;
        }
        response.status(503).json({
          error: "NetworkManager connect failed",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    })
  );

  app.post(
    "/api/paperlesspaper/upload-device-image",
    asyncHandler(async (request, response) => {
      if (!config.memo.apiKey) {
        response.status(500).json({ error: "MEMO_API_KEY is not configured" });
        return;
      }
      if (!config.paperlessPaper.paperId) {
        response
          .status(500)
          .json({ error: "PAPERLESSPAPER_PAPER_ID is not configured" });
        return;
      }
      let body: { image?: unknown };
      try {
        body = await readJsonBody(request);
      } catch {
        response.status(400).json({ error: "Invalid JSON body" });
        return;
      }
      const imageMap = {
        "1": { filename: "calendar-info.png", label: "Bild 1" },
        "2": { filename: "intake-info.png", label: "Bild 2" },
        "3": { filename: "intake-reminder.png", label: "Bild 3" },
      } as const;
      if (body.image !== "1" && body.image !== "2" && body.image !== "3") {
        response.status(400).json({ error: 'image must be "1", "2", or "3"' });
        return;
      }
      const selected = imageMap[body.image];
      try {
        const image = await readFile(
          await paperlessImagePath(selected.filename)
        );
        const form = new FormData();
        form.append(
          "picture",
          new Blob([new Uint8Array(image)], { type: "image/png" }),
          selected.filename
        );
        form.append("settings", JSON.stringify({ orientation: "portrait" }));
        const upstream = await fetch(
          `${config.paperlessPaper.apiUrl}/papers/uploadSingleImage/${config.paperlessPaper.paperId}`,
          {
            method: "POST",
            headers: {
              "x-api-key": config.memo.apiKey,
              accept: "application/json",
            },
            body: form,
          }
        );
        const responseText = await upstream.text();
        if (!upstream.ok) {
          response.status(upstream.status).json({
            error: `PaperlessPaper upload failed with status ${upstream.status}`,
            details: responseText,
          });
          return;
        }
        let data: unknown = responseText;
        try {
          data = responseText ? JSON.parse(responseText) : null;
        } catch {
          // Keep a successful non-JSON response as text.
        }
        response.json({
          success: true,
          image: body.image,
          label: selected.label,
          filename: selected.filename,
          data,
        });
      } catch (error) {
        console.error("Failed to upload PaperlessPaper image", error);
        response
          .status(500)
          .json({ error: "Failed to upload PaperlessPaper image" });
      }
    })
  );

  app.get(
    "/api/test-recordings",
    asyncHandler(async (_request, response) => {
      if (!developmentOnly(response)) return;
      try {
        response.json({ recordings: await listRecordings() });
      } catch (error) {
        storageError(
          response,
          error,
          "Lokale Aufnahme konnte nicht verarbeitet werden."
        );
      }
    })
  );
  app.post(
    "/api/test-recordings",
    asyncHandler(async (request, response) => {
      if (!developmentOnly(response)) return;
      try {
        response
          .status(201)
          .json({ recording: await saveRecordingUpload(request) });
      } catch (error) {
        storageError(
          response,
          error,
          "Lokale Aufnahme konnte nicht verarbeitet werden."
        );
      }
    })
  );
  app.get(
    "/api/test-recordings/evaluation-report",
    asyncHandler(async (_request, response) => {
      if (!developmentOnly(response)) return;
      try {
        response.json({
          report: await generateMedicationEvaluationReport(),
        });
      } catch (error) {
        storageError(
          response,
          error,
          "Evaluationsbericht konnte nicht erstellt werden."
        );
      }
    })
  );
  app.head(
    "/api/test-recordings/evaluation-report/markdown",
    asyncHandler((_request, response) =>
      sendMedicationEvaluationReport(response, true)
    )
  );
  app.get(
    "/api/test-recordings/evaluation-report/markdown",
    asyncHandler((_request, response) =>
      sendMedicationEvaluationReport(response, false)
    )
  );
  app.patch(
    "/api/test-recordings/:id",
    asyncHandler(async (request, response) => {
      if (!developmentOnly(response)) return;
      try {
        const body = JSON.parse(await readRequestText(request, 16 * 1024));
        response.json({
          recording: await updateRecordingAnnotation(
            String(request.params.id),
            body
          ),
        });
      } catch (error) {
        if (error instanceof SyntaxError) {
          response
            .status(400)
            .json({ error: "Annotation ist kein gültiges JSON." });
          return;
        }
        storageError(
          response,
          error,
          "Lokale Aufnahme konnte nicht aktualisiert werden."
        );
      }
    })
  );
  app.patch(
    "/api/test-recordings/:id/medication-test",
    asyncHandler(async (request, response) => {
      if (!developmentOnly(response)) return;
      try {
        const body = JSON.parse(
          await readRequestText(request, MAX_DIAGNOSTICS_UPLOAD_BYTES)
        );
        const result = isObject(body) && "result" in body ? body.result : body;
        const diagnostics =
          isObject(body) && "diagnostics" in body
            ? body.diagnostics
            : undefined;
        response.json({
          recording: await updateRecordingMedicationTest(
            String(request.params.id),
            result,
            diagnostics
          ),
        });
      } catch (error) {
        if (error instanceof SyntaxError) {
          response
            .status(400)
            .json({ error: "Medikamententest ist kein gültiges JSON." });
          return;
        }
        storageError(
          response,
          error,
          "Medikamententest konnte nicht gespeichert werden."
        );
      }
    })
  );

  app.get(
    "/api/test-recordings/:id/medication-test/diagnostics",
    asyncHandler(async (request, response) => {
      if (!developmentOnly(response)) return;
      try {
        const diagnostics = await getRecordingMedicationTestDiagnostics(
          String(request.params.id)
        );
        response.set({
          "Cache-Control": "no-store",
          "Content-Type": "application/json; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        });
        if (Object.hasOwn(request.query, "download")) {
          response.setHeader(
            "Content-Disposition",
            `attachment; filename="${diagnostics.recordingId}-medication-diagnostics.json"`
          );
        }
        response.json(diagnostics);
      } catch (error) {
        storageError(response, error, "Testdiagnostik konnte nicht geladen werden.");
      }
    })
  );
  app.head(
    "/api/test-recordings/:id/medication-test/frames/:frameIndex",
    asyncHandler((request, response) =>
      sendMedicationDiagnosticFrame(request, response, true)
    )
  );
  app.get(
    "/api/test-recordings/:id/medication-test/frames/:frameIndex",
    asyncHandler((request, response) =>
      sendMedicationDiagnosticFrame(request, response, false)
    )
  );

  app.head(
    "/api/test-recordings/:id/annotation",
    asyncHandler((request, response) =>
      sendRecordingAnnotation(request, response, true)
    )
  );
  app.get(
    "/api/test-recordings/:id/annotation",
    asyncHandler((request, response) =>
      sendRecordingAnnotation(request, response, false)
    )
  );

  app.head(
    "/api/test-recordings/:id/screenshot",
    asyncHandler((request, response) => sendScreenshot(request, response, true))
  );
  app.get(
    "/api/test-recordings/:id/screenshot",
    asyncHandler((request, response) =>
      sendScreenshot(request, response, false)
    )
  );
  app.head(
    "/api/test-recordings/:id",
    asyncHandler((request, response) => sendVideo(request, response, true))
  );
  app.get(
    "/api/test-recordings/:id",
    asyncHandler((request, response) => sendVideo(request, response, false))
  );
  app.delete(
    "/api/test-recordings/:id",
    asyncHandler(async (request, response) => {
      if (!developmentOnly(response)) return;
      try {
        await deleteRecording(String(request.params.id));
        response.json({ success: true });
      } catch (error) {
        storageError(
          response,
          error,
          "Lokale Aufnahme konnte nicht verarbeitet werden."
        );
      }
    })
  );

  app.all(exactApiPatterns, (_request, response) => {
    response.status(405).end();
  });

  for (const method of [
    "get",
    "post",
    "put",
    "patch",
    "delete",
    "options",
  ] as const) {
    app[method](
      /^\/api\/.+/,
      asyncHandler(async (request, response) => proxyMemo(request, response))
    );
  }
  app.head(
    /^\/api\/.+/,
    asyncHandler(async (request, response) => proxyMemo(request, response))
  );
  app.all(/^\/api\/.+/, (_request, response) => {
    response.status(405).end();
  });
}
