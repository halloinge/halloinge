import { analysisCompletionOptions } from "../analysis-models.js";
import { providerKey } from "./provider-keys.js";
import { OpenAI } from "openai";
import { config } from "../config.js";
import { summarizeOpenAiUsage } from "./openai-usage.js";

export type DetectType = "intake" | "fall" | "whatDoYouSee";
export type VerificationFocus = "standard" | "contradiction";

export type VideoFrameMetadata = {
  frameIndex?: number;
  offsetMs?: number;
  capturedAt?: string;
};

export const VERIFICATION_MODEL = config.openAi.analysisModel;

const prompts: Record<DetectType, { system: string; user: string }> = {
  intake: {
    user: `You will be given a chronological image sequence (multiple frames) of a person at home.

Goal: detect medication intake (pill-taking).

Mark medication intake when the chronological sequence provides a coherent medication-specific action, even when the pill itself is too small or briefly occluded.
Common false positives: eating, drinking, yawning, coughing, scratching face, smoking, talking on phone, hand near mouth without pills.

Important visual rules:
- A medication organizer may have any recognizable design, color or size. Do not require an ANABOX smart, a yellow cup or one particular dispenser shape.
- Treat unconventional medication-associated containers fairly: a small red multi-compartment holder, a loose cup, a blister, a sachet or another compact container can provide medication context when it is directly handled immediately before the associated mouth movement. Do not classify an unfamiliar container as a snack package merely because it is not a standard pillbox.
- Pills are often too small for the camera, hidden by fingers or occluded at the mouth. Do not require a visible pill if the surrounding sequence is coherent.
- Drinking water and a visibly recognizable swallow are optional, not required.
- Strong sequence evidence is: the person handles or takes something from a recognizable medication container, brings its contents to the mouth (possibly after a hand transfer), reaches or briefly occludes the mouth, and then withdraws the hand or returns it toward the container.
- A complete organizer → hand-to-mouth/contact → withdrawal sequence can be sufficient for tookMedication=true and probability >= 70, even if the pill is never individually visible.
- A hand merely resting near the face without the organizer-related approach and withdrawal remains insufficient.
- Track the medication's plausible path through preparation, transport, mouth contact and withdrawal. It is normal to hold a cup or organizer in one hand and take its contents to the mouth with the other. A visible or coherently implied transfer between hands is allowed; the container-holding hand need not touch the mouth. Do not combine unrelated actions by different hands or people.
- Frame captions contain source-frame and time information. A large time gap is missing evidence, not proof that actions on both sides belong to one continuous event.
- Images may show the whole scene, including preparation before a drinking gesture and people outside the strongest tracked segment. Establish the same person's medication-associated action visually; never combine actions of different people or assume continuity across an occlusion. Inspect earlier candidate actions independently of later drinking.
- Actively search for contradictory object flow: visible release onto a table or another non-medication destination without subsequent retrieval; stationary chin/face support; or neck scratching instead of bringing medication to the mouth. Distinguish normal transfer into the other palm or a medication cup from discarding medication.
- When the exact pill is invisible, object continuity can support intake only if no visible contradiction or alternate destination occurs.
- extractionObserved may remain false when fingers occlude a tiny pill. That alone must not veto an otherwise coherent container → medication-associated mouth contact → withdrawal sequence with no contradictory destination.
- Missing visibility of a tiny pill, an occluded extraction, or holding the container in the other hand are uncertainty, not contradictoryEvidence. Reserve contradictions for observed incompatible actions such as discarding the contents. Drinking alone is insufficient, but subsequent drinking can support an earlier brief medication-associated mouth movement; assess each candidate event, not just the longest drinking sequence.

Return a single JSON object ONLY (no markdown, no extra text) that matches this schema:
{
  "tookMedication": boolean,             // true with strong direct or coherent sequence evidence
  "probability": number,                 // integer 0-100
  "needsMoreImages": boolean,            // true if uncertain due to missing/unclear frames
  "evidence": string[],                  // 1-5 short bullet-like strings (German)
  "alternatives": string[],              // 0-3 plausible non-medication explanations (German)
  "organizerRecognized": boolean,
  "extractionObserved": boolean,
  "mouthContactObserved": boolean,
  "sameHandContinuity": number,          // integer 0-100, action/object continuity; allow coherent hand transfers
  "discardObserved": boolean,
  "stationaryFaceTouch": boolean,
  "contradictoryEvidence": string[],     // 0-5 short strings (German)
  "answer": string,                      // direct patient feedback in German (1 sentence)
  "reason": string                       // short German explanation (1-2 sentences)
}

Rules:
- If tookMedication is true, probability must be >= 70.
- If probability is < 50, tookMedication must be false.
- If intake cannot be confirmed because a medication container is visible but only drinking or incomplete preparation/transport is shown, set needsMoreImages to true. Missing extraction alone is not an observed contradiction or proof of non-intake. An otherwise coherent medication-associated action can still confirm intake.
- Evaluate continuity of the medication-associated action, including plausible hand transfers. Do not lower sameHandContinuity merely because the other hand holds the container. A coherent container-to-mouth action can suffice even when the pill or exact extraction is occluded; isolated drinking or unrelated face touching still cannot confirm intake.
- If discardObserved is true, tookMedication must be false for that candidate event.
- A stationary hand at chin, lips, face or neck is not mouth transport.
- Do not mention "KI" or "Modell". Address the patient respectfully using the informal German du, never the formal Sie.`,
    system: `You are a professional caregiver observing an elderly patient through a home camera.
You must be cautious and avoid false alarms.
You answer in German.
You output ONLY valid JSON, matching the requested schema exactly.`,
  },
  fall: {
    user: `You will be given a chronological image sequence (multiple frames) of an elderly person at home.

Goal: detect a fall.

Be conservative: Only mark as a fall if there is clear evidence the person is on the ground or in an obviously fallen posture, and not just bending, sitting, kneeling, or picking something up.

Return a single JSON object ONLY (no markdown, no extra text) that matches this schema:
{
  "fallDetected": boolean,
  "probability": number,         // integer 0-100
  "needsMoreImages": boolean,
  "evidence": string[],          // 1-5 short bullet-like strings (German)
  "answer": string,              // direct patient feedback in German (1 sentence)
  "reason": string               // short German explanation (1-2 sentences)
}

Rules:
- If fallDetected is true, probability must be >= 70.
- If probability is < 50, fallDetected must be false.
- Do not mention "KI" or "Modell". Address the patient respectfully using the informal German du, never the formal Sie.`,
    system: `You are a professional caregiver observing an elderly patient through a home camera.
You must be cautious and avoid false alarms.
You answer in German.
You output ONLY valid JSON, matching the requested schema exactly.`,
  },
  whatDoYouSee: {
    user: `What do you see? Describe the scene in 10-20 short sentences.`,
    system: `You answer in German.
Keep it factual and concise.`,
  },
};

function parseJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("No JSON object found");
  }
}

export async function analyzeVideo(input: {
  model?: string;
  detect: DetectType;
  images: string[];
  frameMetadata?: VideoFrameMetadata[];
  verificationFocus?: VerificationFocus;
}): Promise<Record<string, unknown> | undefined> {
  const apiKey = await providerKey("openai");
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
  const model = input.model || VERIFICATION_MODEL;
  const openAi = new OpenAI({ apiKey });
  const verificationFocus = input.verificationFocus || "standard";
  const focusInstruction =
    input.detect === "intake" && verificationFocus === "contradiction"
      ? `\n\nReview the additional chronological context for actual contradictions: discarding an object, another destination, or unrelated stationary face contact. Holding a container in the other hand, a coherent hand transfer, or a tiny occluded pill is not itself a contradiction. Retain a positive result if the medication-associated container-to-mouth action remains the best explanation. State missing evidence as uncertainty rather than inventing a contradictory event.`
      : "";
  const evidenceContent = input.images.flatMap((url, index) => {
    const metadata = input.frameMetadata?.[index];
    const sourceFrame =
      typeof metadata?.frameIndex === "number"
        ? `source frame ${metadata.frameIndex}`
        : `sequence frame ${index + 1}`;
    const time =
      typeof metadata?.offsetMs === "number"
        ? `, t=${(metadata.offsetMs / 1_000).toFixed(2)}s`
        : "";
    const capturedAt = metadata?.capturedAt
      ? `, captured=${metadata.capturedAt}`
      : "";
    return [
      {
        type: "text" as const,
        text: `Evidence ${index + 1}/${input.images.length}: ${sourceFrame}${time}${capturedAt}`,
      },
      {
        type: "image_url" as const,
        image_url: { url },
      },
    ];
  });
  const providerStartedAt = performance.now();
  const response = await openAi.chat.completions.create({
    model,
    service_tier: "default",
    messages: [
      { role: "system", content: prompts[input.detect].system },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `${prompts[input.detect].user}${focusInstruction}`,
          },
          ...evidenceContent,
        ],
      },
    ],
    ...analysisCompletionOptions(model, 1024),
  }).catch(() => { throw new Error("OpenAI analysis unavailable"); });
  const timing = { providerMs: performance.now() - providerStartedAt };
  const output = response.choices[0]?.message?.content ?? "";
  const aiUsage = summarizeOpenAiUsage({
    model: response.model || model,
    serviceTier: response.service_tier,
    usage: response.usage,
  });
  if (input.detect === "whatDoYouSee") {
    const trimmed = output.trim();
    return trimmed
      ? { answer: trimmed, reason: trimmed, timing, ...(aiUsage ? { aiUsage } : {}) }
      : undefined;
  }
  try {
    const result = parseJsonObject(output) as Record<string, unknown>;
    return { ...result, timing, ...(aiUsage ? { aiUsage } : {}) };
  } catch (error) {
    console.error("Failed to parse JSON from GPT", error);
    return undefined;
  }
}
