import mongoose from 'mongoose';
import type { Document, Model, Schema } from 'mongoose';

export type TelephonyDirection = 'incoming' | 'outgoing';
export type TelephonyCallStatus = 'permitted' | 'ringing' | 'in-progress' | 'completed' | 'released' | 'failed';
export type TelephonyCostStatus = 'pending' | 'estimated' | 'actual';

export interface TelephonyCallDocument extends Document {
  callId: string;
  permitId?: string;
  reservationId: string;
  organization: mongoose.Types.ObjectId;
  device: mongoose.Types.ObjectId;
  patient: mongoose.Types.ObjectId;
  deviceIdentity: string;
  direction: TelephonyDirection;
  status: TelephonyCallStatus;
  contactId: string;
  contactName: string;
  phoneNumber: string;
  phoneType?: 'landline' | 'mobile';
  callerId: string;
  maxDurationSeconds: number;
  estimatedRateUsdPerMinute: number;
  parentCallSid?: string;
  childCallSid?: string;
  durationSeconds: number;
  twilioStatus?: string;
  costStatus: TelephonyCostStatus;
  costReconcileAttempts: number;
  lastCostCheckAt?: Date;
  expiresAt: Date;
  completedAt?: Date;
}

const telephonyCallSchema: Schema<TelephonyCallDocument> = new mongoose.Schema(
  {
    callId: { type: String, required: true, unique: true, index: true },
    permitId: { type: String, unique: true, sparse: true, index: true },
    reservationId: { type: String, required: true, unique: true, index: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true, index: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceIdentity: { type: String, required: true, trim: true },
    direction: { type: String, enum: ['incoming', 'outgoing'], required: true, index: true },
    status: {
      type: String,
      enum: ['permitted', 'ringing', 'in-progress', 'completed', 'released', 'failed'],
      required: true,
      index: true,
    },
    contactId: { type: String, required: true, trim: true },
    contactName: { type: String, required: true, trim: true, maxlength: 160 },
    phoneNumber: { type: String, required: true, trim: true },
    phoneType: { type: String, enum: ['landline', 'mobile'] },
    callerId: { type: String, required: true, trim: true },
    maxDurationSeconds: { type: Number, required: true, min: 60, max: 14_400 },
    estimatedRateUsdPerMinute: { type: Number, required: true, min: 0 },
    parentCallSid: { type: String, trim: true, index: true },
    childCallSid: { type: String, trim: true, index: true },
    durationSeconds: { type: Number, required: true, min: 0, default: 0 },
    twilioStatus: { type: String, trim: true },
    costStatus: { type: String, enum: ['pending', 'estimated', 'actual'], required: true, default: 'pending', index: true },
    costReconcileAttempts: { type: Number, required: true, min: 0, default: 0 },
    lastCostCheckAt: { type: Date },
    expiresAt: { type: Date, required: true },
    completedAt: { type: Date },
  },
  { collection: 'telephonyCalls', timestamps: true },
);

telephonyCallSchema.index({ organization: 1, createdAt: -1 });
telephonyCallSchema.index({ patient: 1, status: 1, createdAt: -1 });
telephonyCallSchema.index({ status: 1, costStatus: 1, lastCostCheckAt: 1 });
telephonyCallSchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 30 * 24 * 60 * 60,
    partialFilterExpression: { status: { $in: ['completed', 'released', 'failed'] } },
  },
);

const TelephonyCall: Model<TelephonyCallDocument> = mongoose.model<TelephonyCallDocument>(
  'TelephonyCall',
  telephonyCallSchema,
);

export default TelephonyCall;
