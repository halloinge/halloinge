import type { PaginatedModel } from '../types/pagination.js';
import mongoose from 'mongoose';
import { toJSON, paginate } from '@internetderdinge/api';

const notificationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
    },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', immutable: true },
    conditions: { type: Array },
    actions: { type: Array },
  },
  {
    timestamps: true,
  },
);

// add plugin that converts mongoose to json
notificationSchema.plugin(toJSON);
notificationSchema.plugin(paginate);

type Fields = mongoose.InferSchemaType<typeof notificationSchema>;
export default mongoose.model<Fields, PaginatedModel<Fields>>('Notification', notificationSchema);
