import mongoose from 'mongoose';
import type { Document, Model, Schema } from 'mongoose';
import { toJSON } from '@internetderdinge/api';

export interface AiUsageDocument extends Document {
  organization: mongoose.Types.ObjectId;
  provider: string;
  modelName: string;
  feature: string;
  source: string;
  externalRequestId?: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  durationSeconds: number;
  direction?: 'incoming' | 'outgoing';
  costMicrosEur: number;
  estimated: boolean;
  sourceCurrency: string;
  sourceCost: number;
  exchangeRateToEur: number;
  pricing?: Record<string, unknown>;
  occurredAt: Date;
}

const aiUsageSchema: Schema<AiUsageDocument> = new mongoose.Schema(
  {
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    provider: { type: String, required: true, trim: true, lowercase: true, index: true },
    modelName: { type: String, required: true, trim: true, index: true },
    feature: { type: String, required: true, trim: true, index: true },
    source: { type: String, required: true, trim: true },
    externalRequestId: { type: String, trim: true },
    inputTokens: { type: Number, required: true, min: 0, default: 0 },
    cachedInputTokens: { type: Number, required: true, min: 0, default: 0 },
    outputTokens: { type: Number, required: true, min: 0, default: 0 },
    reasoningTokens: { type: Number, required: true, min: 0, default: 0 },
    totalTokens: { type: Number, required: true, min: 0, default: 0 },
    durationSeconds: { type: Number, required: true, min: 0, default: 0 },
    direction: { type: String, enum: ['incoming', 'outgoing'] },
    costMicrosEur: { type: Number, required: true, min: 0, default: 0 },
    estimated: { type: Boolean, required: true, default: true },
    sourceCurrency: { type: String, required: true, trim: true, uppercase: true, default: 'EUR' },
    sourceCost: { type: Number, required: true, min: 0, default: 0 },
    exchangeRateToEur: { type: Number, required: true, min: 0, default: 1 },
    pricing: { type: mongoose.Schema.Types.Mixed, default: undefined },
    occurredAt: { type: Date, required: true, index: true, default: Date.now },
  },
  { collection: 'aiUsageEvents', timestamps: true }
);

aiUsageSchema.index({ organization: 1, occurredAt: -1 });
aiUsageSchema.index({ organization: 1, provider: 1, occurredAt: -1 });
aiUsageSchema.index(
  { organization: 1, externalRequestId: 1 },
  { unique: true, partialFilterExpression: { externalRequestId: { $type: 'string' } } }
);
aiUsageSchema.plugin((schema) => toJSON(schema, true));

const AiUsage: Model<AiUsageDocument> = mongoose.model<AiUsageDocument>('AiUsage', aiUsageSchema);

export default AiUsage;
