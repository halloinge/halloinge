import mongoose from 'mongoose';
import type { Document, Model } from 'mongoose';

export interface DeviceCredentialDocument extends Document {
  device: mongoose.Types.ObjectId;
  keyHash: string;
  hardwareDeviceId?: string;
  lastUsedAt?: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const deviceCredentialSchema = new mongoose.Schema<DeviceCredentialDocument>(
  {
    device: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true, unique: true, index: true },
    keyHash: { type: String, required: true, unique: true, index: true },
    hardwareDeviceId: { type: String, unique: true, sparse: true, index: true },
    lastUsedAt: { type: Date },
    revokedAt: { type: Date },
  },
  { timestamps: true },
);

const DeviceCredential: Model<DeviceCredentialDocument> =
  (mongoose.models.DeviceCredential as Model<DeviceCredentialDocument>) ||
  mongoose.model<DeviceCredentialDocument>('DeviceCredential', deviceCredentialSchema);

export default DeviceCredential;
