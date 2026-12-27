import mongoose from 'mongoose';
import DetectionEvent from './detectionEvents.model.js';

const MAX_EVIDENCE_FRAMES = 6;
const MAX_EVIDENCE_BYTES = 1_500_000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i;

type IncomingEvidence = {
  dataUrl: string;
  capturedAt: string;
  sourceFrameIndex: number;
  relevance: number;
};

type IncomingAiUsage = {
  provider: string;
  model: string;
  serviceTier: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cost: {
    currency: 'USD' | 'EUR';
    inputUsd?: number;
    cachedInputUsd?: number;
    outputUsd?: number;
    totalUsd?: number;
    totalEur?: number;
    estimated: boolean;
    pricing: Record<string, unknown>;
  };
};

export type IncomingEvent = {
  schemaVersion: number;
  runId: string;
  type: string;
  trigger: string;
  status: string;
  startedAt: string;
  endedAt: string;
  localConfidence?: number | null;
  aiConfidence?: number | null;
  summary: string;
  evidence?: IncomingEvidence[];
  aiUsage?: IncomingAiUsage | null;
  aiResult?: Record<string, unknown>;
  debug?: Record<string, unknown>;
};

function decodeEvidence(frame: IncomingEvidence) {
  const match = DATA_URL.exec(frame.dataUrl);
  if (!match) throw new Error('Invalid evidence image');
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > MAX_EVIDENCE_BYTES) {
    throw new Error('Evidence image is empty or too large');
  }
  return {
    contentType: match[1].toLowerCase(),
    data,
    size: data.length,
    capturedAt: new Date(frame.capturedAt),
    sourceFrameIndex: frame.sourceFrameIndex,
    relevance: frame.relevance,
  };
}

const eventResponse = (entry: any) => ({
  id: String(entry._id ?? entry.id),
  runId: entry.runId,
  schemaVersion: entry.schemaVersion,
  type: entry.type,
  trigger: entry.trigger,
  status: entry.status,
  patient: String(entry.patient),
  device: String(entry.device),
  ...(entry.organization ? { organization: String(entry.organization) } : {}),
  startedAt: new Date(entry.startedAt).toISOString(),
  endedAt: new Date(entry.endedAt).toISOString(),
  localConfidence: entry.localConfidence ?? null,
  aiConfidence: entry.aiConfidence ?? null,
  summary: entry.summary,
  aiUsage: entry.aiUsage || null,
  aiResult: entry.aiResult || {},
  debug: entry.debug || {},
  evidence: (entry.evidence || []).map((frame: any) => ({
    id: String(frame._id ?? frame.id),
    contentType: frame.contentType,
    size: frame.size,
    capturedAt: new Date(frame.capturedAt).toISOString(),
    sourceFrameIndex: frame.sourceFrameIndex,
    relevance: frame.relevance,
  })),
  feedback: entry.feedback
    ? {
        rating: entry.feedback.rating,
        note: entry.feedback.note || '',
        updatedAt: new Date(entry.feedback.updatedAt).toISOString(),
      }
    : null,
  createdAt: entry.createdAt ? new Date(entry.createdAt).toISOString() : undefined,
});

export async function createFromDeviceLog(input: {
  deviceId: string;
  patient?: string;
  organization?: string;
  event?: IncomingEvent;
}) {
  if (!input.event || !input.patient) return null;
  const evidence = (input.event.evidence || []).slice(0, MAX_EVIDENCE_FRAMES).map(decodeEvidence);
  const update = {
    ...input.event,
    patient: input.patient,
    device: input.deviceId,
    ...(input.organization ? { organization: input.organization } : {}),
    startedAt: new Date(input.event.startedAt),
    endedAt: new Date(input.event.endedAt),
    evidence,
  };
  const entry = await DetectionEvent.findOneAndUpdate(
    { runId: input.event.runId },
    { $setOnInsert: update },
    { upsert: true, new: true }
  ).select('+evidence.data');
  return eventResponse(entry);
}

export async function listForPatient(input: { patientId: string; type?: string; limit?: number }) {
  const limit = Math.max(1, Math.min(input.limit || 50, 200));
  const filter: Record<string, unknown> = { patient: input.patientId };
  if (input.type) filter.type = input.type;
  const entries = await DetectionEvent.find(filter).sort({ startedAt: -1 }).limit(limit).lean();
  return entries.map(eventResponse);
}

export async function getEvidenceFrame(input: { patientId: string; eventId: string; frameId: string }) {
  if (!mongoose.isValidObjectId(input.eventId) || !mongoose.isValidObjectId(input.frameId)) return null;
  const entry: any = await DetectionEvent.findOne({
    _id: input.eventId,
    patient: input.patientId,
  }).select('+evidence.data');
  const frame = entry?.evidence?.id(input.frameId);
  if (!frame) return null;
  return { contentType: frame.contentType, data: frame.data, size: frame.size };
}

export async function setFeedback(input: {
  patientId: string;
  eventId: string;
  rating: 'correct' | 'incorrect';
  note?: string;
  updatedBy?: string;
}) {
  const entry = await DetectionEvent.findOneAndUpdate(
    { _id: input.eventId, patient: input.patientId },
    {
      $set: {
        feedback: {
          rating: input.rating,
          note: input.note || '',
          updatedAt: new Date(),
          updatedBy: input.updatedBy,
        },
      },
    },
    { new: true }
  );
  return entry ? eventResponse(entry) : null;
}
