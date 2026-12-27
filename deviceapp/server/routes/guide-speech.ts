import { configuredAddressMode, deviceText, type AddressMode } from "../../src/lib/deviceAddress.js";
import type { Application } from "express";
import { GUIDE_SPEECH, type GuideSpeechId } from "../../src/lib/deviceGuide.js";
import { providerKey } from "../services/provider-keys.js";
import { asyncHandler, HttpError, readRequestText } from "../http-utils.js";
import { validatePairedSpeechDevice } from "./movement-coach-speech.js";

export function parseGuideSpeechId(body: unknown): GuideSpeechId {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => key !== "id" && key !== "addressMode") ||
      ("addressMode" in body && body.addressMode !== "formal" && body.addressMode !== "informal") || !("id" in body) || typeof body.id !== "string" ||
      !Object.hasOwn(GUIDE_SPEECH, body.id)) throw new HttpError("Invalid guide step", 400);
  return body.id as GuideSpeechId;
}

const audioCache = new Map<string, Buffer>();
const pendingAudio = new Map<string, Promise<Buffer>>();
async function guideAudio(id: GuideSpeechId, addressMode: AddressMode): Promise<Buffer> {
  const cacheKey = `${addressMode}:${id}`;
  const cached = audioCache.get(cacheKey);
  if (cached) return cached;
  const pending = pendingAudio.get(cacheKey);
  if (pending) return pending;
  const request = (async () => {
    const apiKey = await providerKey("openai");
    if (!apiKey) throw new HttpError("Speech is not configured", 503);
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: "marin", input: deviceText(GUIDE_SPEECH[id], addressMode),
        speed: 0.85, response_format: "mp3",
        instructions: "Sprich auf Deutsch. Sprich ruhig, warm und sehr deutlich für ältere Menschen. Mache kurze Pausen zwischen den Sätzen. Bleibe respektvoll und erwachsen. Lies nur den vorgegebenen Text vor." }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new HttpError("Speech is unavailable", 502);
    const audio = Buffer.from(await response.arrayBuffer());
    audioCache.set(cacheKey, audio);
    return audio;
  })();
  pendingAudio.set(cacheKey, request);
  try { return await request; }
  catch (error) { if (error instanceof HttpError) throw error; throw new HttpError("Speech is unavailable", 502); }
  finally { pendingAudio.delete(cacheKey); }
}

export function registerGuideSpeechRoutes(app: Application): void {
  app.post("/api/guide/speech", asyncHandler(async (request, response) => {
    let body: unknown;
    try { body = JSON.parse(await readRequestText(request, 512)); }
    catch { throw new HttpError("Invalid guide request", 400); }
    const id = parseGuideSpeechId(body);
    await validatePairedSpeechDevice(request);
    const addressMode = configuredAddressMode((body as { addressMode?: unknown }).addressMode);
    const audio = await guideAudio(id, addressMode);
    response.set({ "content-type": "audio/mpeg", "cache-control": "private, max-age=86400" }).send(audio);
  }));
  app.all(/^\/api\/guide\/speech$/, (_request, response) => response.status(405).end());
}
