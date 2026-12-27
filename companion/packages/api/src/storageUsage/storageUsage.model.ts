import mongoose from 'mongoose';
import type { Document, Model, Schema } from 'mongoose';

export const DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES = 500 * 1024 * 1024;

export interface OrganizationStorageUsageDocument extends Document {
  organization: mongoose.Types.ObjectId;
  limitBytes: number;
  usedBytes: number;
}

const organizationStorageUsageSchema: Schema<OrganizationStorageUsageDocument> = new mongoose.Schema(
  {
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      unique: true,
      index: true,
    },
    limitBytes: {
      type: Number,
      required: true,
      min: 1,
      default: DEFAULT_ORGANIZATION_STORAGE_LIMIT_BYTES,
    },
    usedBytes: { type: Number, required: true, min: 0, default: 0 },
  },
  { collection: 'organizationStorageUsage', timestamps: true }
);

const OrganizationStorageUsage: Model<OrganizationStorageUsageDocument> =
  mongoose.models.OrganizationStorageUsage ||
  mongoose.model<OrganizationStorageUsageDocument>('OrganizationStorageUsage', organizationStorageUsageSchema);

export default OrganizationStorageUsage;
