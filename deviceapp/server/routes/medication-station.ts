import { patientAnalysisModel } from "../services/analysis-model-settings.js";
import type { Application, RequestHandler } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import { config } from "../config.js";
import { readRequestText } from "../http-utils.js";
import { createVisionReader } from "../services/medication-station-vision.js";
import { packageResultSchema } from "../../src/lib/medicationStationSchema.js";
const imageSchema = z
  .string()
  .max(3_000_000)
  .regex(/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/);
const payloadSchema = z
  .object({
    image: imageSchema.optional(),
    images: z.array(imageSchema).min(1).max(3).optional(),
    frameId: z.number().int().nonnegative(),
  })
  .strict()
  .refine(
    (p) => Boolean(p.image) !== Boolean(p.images),
    "Provide either image or images"
  )
  .refine(
    (p) =>
      (p.images ?? [p.image ?? ""]).reduce(
        (sum, image) => sum + image.length,
        0
      ) <= 6_000_000
  );
type Reader = (
  image: string | string[],
  signal: AbortSignal
) => Promise<z.infer<typeof packageResultSchema>>;
export function registerMedicationStationRoutes(
  app: Application,
  options: { reader?: Reader | null; now?: () => number } = {}
) {
  const reader =
    options.reader === undefined
      ? config.openAi.apiKey
        ? createVisionReader(config.openAi.apiKey, config.openAi.packageModel)
        : null
      : options.reader;
  const now = options.now ?? Date.now;
  const clients = new Map<string, { at: number; busy: boolean }>();
  const sameOrigin: RequestHandler = (req, res, next) => {
    if (req.get("sec-fetch-site") === "cross-site") {
      res
        .status(403)
        .json({ error: "Anfrage aus fremdem Ursprung abgelehnt." });
      return;
    }
    if (req.method === "POST" && !req.is("application/json")) {
      res.status(415).json({ error: "Ungültiges Anfrageformat." });
      return;
    }
    res.setHeader("cache-control", "no-store");
    next();
  };
  app.get("/api/medication-station/config", sameOrigin, (_req, res) => {
    res.json({ packageRecognition: Boolean(reader), intervalMs: 12000 });
  });
  app.post("/api/medication-station/packages", sameOrigin, async (req, res) => {
    let payload: z.infer<typeof payloadSchema>;
    try {
      payload = payloadSchema.parse(
        JSON.parse(await readRequestText(req, 6_100_000))
      );
    } catch {
      res.status(400).json({ error: "Ungültiges oder zu großes Kamerabild." });
      return;
    }
    if (!reader) {
      res.status(503).json({
        error:
          "Packungserkennung ist noch nicht eingerichtet. Die Positionsverfolgung funktioniert weiterhin.",
      });
      return;
    }
    const key = createHash("sha256")
      .update(
        req.get("x-device-key") || res.locals.aiUser?.sub || req.ip || "session"
      )
      .digest("hex");
    for (const [id, value] of clients)
      if (!value.busy && now() - value.at > 60000) clients.delete(id);
    const last = clients.get(key);
    if (
      clients.size >= 1000 ||
      last?.busy ||
      (last && now() - last.at < 6000)
    ) {
      res.setHeader("Retry-After", "6");
      res
        .status(429)
        .json({ error: "Bitte kurz auf die nächste Bildanalyse warten." });
      return;
    }
    const state = { at: now(), busy: true };
    clients.set(key, state);
    const abort = new AbortController(),
      timeout = setTimeout(() => abort.abort(), 28000);
    res.on("close", () => abort.abort());
    try {
      const selectedReader =
        options.reader === undefined
          ? createVisionReader(
              config.openAi.apiKey,
              await patientAnalysisModel(
                req.get("x-device-key") || "",
                "packages"
              )
            )
          : reader;
      const result = packageResultSchema.parse(
        await selectedReader(payload.images ?? payload.image!, abort.signal)
      );
      if (!res.destroyed)
        res.json({
          ...result,
          frameId: payload.frameId,
          analyzedAt: new Date().toISOString(),
        });
    } catch {
      if (!res.destroyed)
        res.status(502).json({
          error:
            "Beschriftung konnte nicht gelesen werden. Lege die bedruckte Seite sichtbar hin und versuche es erneut.",
        });
    } finally {
      state.busy = false;
      clearTimeout(timeout);
    }
  });
}
