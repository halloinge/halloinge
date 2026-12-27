import mongoose from 'mongoose';
import type { Document, Model, Schema } from 'mongoose';
import { toJSON } from '@internetderdinge/api';

export interface AiBudgetDocument extends Document {
  organization: mongoose.Types.ObjectId;
  dailyLimitMicrosEur: number | null;
  monthlyLimitMicrosEur: number | null;
  maxCallMinutes: number;
  timeZone: string;
  dayKey: string;
  dayActualMicrosEur: number;
  dayReservedMicrosEur: number;
  monthKey: string;
  monthActualMicrosEur: number;
  monthReservedMicrosEur: number;
  appliedReservationIds: string[];
  appliedMonthlyChargeKeys: string[];
}

const aiBudgetSchema: Schema<AiBudgetDocument> = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      unique: true,
      immutable: true,
    },
    dailyLimitMicrosEur: { type: Number, min: 0, default: null },
    monthlyLimitMicrosEur: { type: Number, min: 0, default: null },
    maxCallMinutes: { type: Number, min: 1, max: 240, required: true, default: 30 },
    timeZone: { type: String, required: true, default: 'Europe/Berlin' },
    dayKey: { type: String, required: true, default: '' },
    dayActualMicrosEur: { type: Number, required: true, min: 0, default: 0 },
    dayReservedMicrosEur: { type: Number, required: true, min: 0, default: 0 },
    monthKey: { type: String, required: true, default: '' },
    monthActualMicrosEur: { type: Number, required: true, min: 0, default: 0 },
    monthReservedMicrosEur: { type: Number, required: true, min: 0, default: 0 },
    appliedReservationIds: { type: [String], required: true, default: [] },
    appliedMonthlyChargeKeys: { type: [String], required: true, default: [] },
  },
  { collection: 'organizationAiBudgets', timestamps: true }
);

aiBudgetSchema.plugin((schema) => toJSON(schema, true));

const AiBudget: Model<AiBudgetDocument> = mongoose.model<AiBudgetDocument>('AiBudget', aiBudgetSchema);

export default AiBudget;
