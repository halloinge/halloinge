import mongoose from 'mongoose';
import type { Document, Model, Schema } from 'mongoose';
import { toJSON } from '@internetderdinge/api';

export interface DetectionEventDocument extends Document {
  runId: string;
  schemaVersion: number;
  type: string;
  trigger: string;
  status: string;
  patient: mongoose.Types.ObjectId;
  device: mongoose.Types.ObjectId;
  organization?: mongoose.Types.ObjectId;
  startedAt: Date;
  endedAt: Date;
  localConfidence?: number | null;
  aiConfidence?: number | null;
  summary: string;
  aiUsage?: Record<string, unknown> | null;
  aiResult: Record<string, unknown>;
  debug: Record<string, unknown>;
}

const evidenceFrameSchema = new mongoose.Schema(
  {
    contentType: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    data: { type: Buffer, required: true, select: false },
    size: { type: Number, required: true },
    capturedAt: { type: Date, required: true },
    sourceFrameIndex: { type: Number, required: true },
    relevance: { type: Number, min: 0, max: 1, required: true },
  },
  { _id: true }
);

const feedbackSchema = new mongoose.Schema(
  {
    rating: { type: String, enum: ['correct', 'incorrect'], required: true },
    note: { type: String, trim: true, maxlength: 1000 },
    updatedAt: { type: Date, required: true },
    updatedBy: { type: String, trim: true },
  },
  { _id: false }
);

const detectionEventSchema: Schema = new mongoose.Schema(
  {
    runId: { type: String, required: true, unique: true, index: true },
    schemaVersion: { type: Number, required: true, default: 1 },
    type: { type: String, required: true, index: true },
    trigger: { type: String, required: true },
    status: {
      type: String,
      enum: ['confirmed', 'probable', 'uncertain', 'not_detected', 'failed'],
      required: true,
      index: true,
    },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true, index: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, required: true },
    localConfidence: { type: Number, min: 0, max: 1, default: null },
    aiConfidence: { type: Number, min: 0, max: 1, default: null },
    summary: { type: String, trim: true, maxlength: 4000, required: true },
    evidence: { type: [evidenceFrameSchema], default: [] },
    aiUsage: { type: mongoose.Schema.Types.Mixed, default: null },
    aiResult: { type: mongoose.Schema.Types.Mixed, default: {} },
    debug: { type: mongoose.Schema.Types.Mixed, default: {} },
    feedback: { type: feedbackSchema, default: undefined },
  },
  { collection: 'detectionEvents', timestamps: true }
);

detectionEventSchema.index({ patient: 1, startedAt: -1 });
detectionEventSchema.index({ patient: 1, type: 1, startedAt: -1 });
detectionEventSchema.plugin((schema) => toJSON(schema, true));

const DetectionEvent: Model<DetectionEventDocument> = mongoose.model<DetectionEventDocument>(
  'DetectionEvent',
  detectionEventSchema
);

export default DetectionEvent;
