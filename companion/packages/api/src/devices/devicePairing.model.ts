import mongoose from 'mongoose';
import type { Document, Model } from 'mongoose';

export type DevicePairingStatus = 'pending' | 'claimed' | 'exchanged';

export interface DevicePairingDocument extends Document {
  pairingId: string;
  secretHash: string;
  deviceHardwareId: string;
  name?: string;
  status: DevicePairingStatus;
  organization?: mongoose.Types.ObjectId;
  device?: mongoose.Types.ObjectId;
  reconnectCredentialHash?: string;
  claimedBy?: string;
  claimedAt?: Date;
  exchangedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const devicePairingSchema = new mongoose.Schema<DevicePairingDocument>(
  {
    pairingId: { type: String, required: true, unique: true, index: true },
    secretHash: { type: String, required: true },
    deviceHardwareId: { type: String, required: true, index: true },
    name: { type: String },
    status: { type: String, enum: ['pending', 'claimed', 'exchanged'], default: 'pending', required: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device' },
    reconnectCredentialHash: { type: String },
    claimedBy: { type: String },
    claimedAt: { type: Date },
    exchangedAt: { type: Date },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);

const DevicePairing: Model<DevicePairingDocument> =
  (mongoose.models.DevicePairing as Model<DevicePairingDocument>) ||
  mongoose.model<DevicePairingDocument>('DevicePairing', devicePairingSchema);

export default DevicePairing;
