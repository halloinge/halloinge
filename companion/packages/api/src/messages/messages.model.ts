import type { PaginatedModel } from '../types/pagination.js';
import { toJSON, paginate } from '@internetderdinge/api';
import mongoose from 'mongoose';
import { config } from '@internetderdinge/api';
const messagesSchema = new mongoose.Schema(
  {
    bullmqId: {
      type: String,
      index: true,
    },
    name: {
      type: String,
    },
    type: { type: String },
    nextRunAt: { type: Date },
    lastRunAt: { type: Date },
    lastFinishedAt: { type: Date },
    failCount: { type: Number, default: 0 },
    result: {
      disableAlarm: { type: String, default: 'unread' },
      status: { type: String, default: 'unread' },
    },
    data: {
      originalId: { type: mongoose.Schema.Types.ObjectId },
      occurrenceAt: { type: Date },
      original: { type: Object },
      user: { type: mongoose.Schema.Types.ObjectId },
      deviceNotifications: {
        user: { type: String },
      },
      organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', immutable: true },
      kind: { type: String },
      status: { type: String, default: 'unread' },
      message: { type: String },
      title: { type: String },
      image: { type: String },
      url: { type: String },
      deliveryStatus: { type: String },
      failureReason: { type: String },
      deliveryResult: { type: Object },
    },
  },
  {
    collection: config.env === 'production' ? 'messages' : 'messages',
    timestamps: true,
  },
);

// Add plugin that converts mongoose to JSON
messagesSchema.plugin((schema) => toJSON(schema, true));
messagesSchema.plugin(paginate);
messagesSchema.index({ 'data.deviceNotifications.user': 1, createdAt: -1 });
messagesSchema.index({ 'data.deliveryStatus': 1, createdAt: -1 });
messagesSchema.index({ 'data.deliveryResult.status': 1, createdAt: -1 });
messagesSchema.index({ name: 1, 'data.organization': 1, 'data.kind': 1, 'data.originalId': 1, 'data.occurrenceAt': 1 });

type Fields = mongoose.InferSchemaType<typeof messagesSchema>;
export type MessageDocument = mongoose.HydratedDocument<Fields>;
export default mongoose.model<Fields, PaginatedModel<Fields>>('Messages', messagesSchema);
