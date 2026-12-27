import mongoose from 'mongoose';
import type { Document, Model, Schema } from 'mongoose';

export interface AiReservationDocument extends Document {
  reservationId: string;
  organization: mongoose.Types.ObjectId;
  provider: string;
  modelName: string;
  feature: string;
  source: string;
  reservedMicrosEur: number;
  dayKey: string;
  monthKey: string;
  status: 'pending' | 'settled' | 'released';
  expiresAt: Date;
  settledAt?: Date;
}

const aiReservationSchema: Schema<AiReservationDocument> = new mongoose.Schema(
  {
    reservationId: { type: String, required: true, unique: true, index: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    provider: { type: String, required: true, trim: true, lowercase: true },
    modelName: { type: String, required: true, trim: true },
    feature: { type: String, required: true, trim: true },
    source: { type: String, required: true, trim: true },
    reservedMicrosEur: { type: Number, required: true, min: 0 },
    dayKey: { type: String, required: true },
    monthKey: { type: String, required: true },
    status: { type: String, enum: ['pending', 'settled', 'released'], required: true, default: 'pending' },
    expiresAt: { type: Date, required: true },
    settledAt: { type: Date },
  },
  { collection: 'aiUsageReservations', timestamps: true },
);

aiReservationSchema.index({ organization: 1, status: 1, expiresAt: 1 });
// Pending rows must remain available for reconciliation even after their
// reservation window elapsed. Only terminal rows may be removed by TTL;
// otherwise a dormant organization could keep an orphaned reserved amount.
aiReservationSchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 7 * 24 * 60 * 60,
    partialFilterExpression: { status: { $in: ['settled', 'released'] } },
  },
);

const AiReservation: Model<AiReservationDocument> = mongoose.model<AiReservationDocument>(
  'AiReservation',
  aiReservationSchema,
);

export default AiReservation;
