import type { PaginatedModel } from '../types/pagination.js';
import mongoose from 'mongoose';
import { toJSON, paginate } from '@internetderdinge/api';

const aiSchema = new mongoose.Schema(
  {
    name: {
      type: String,
    },
    kind: {
      type: String, // e.g., 'intake', 'fall'
    },
    meta: { type: Object },
    patient: { type: mongoose.Schema.Types.ObjectId },
    device: { type: mongoose.Schema.Types.ObjectId },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      immutable: true,
    },
    calendarEntries: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Calendar' }],
  },
  {
    toObject: {
      virtuals: true,
    },
    toJSON: {
      virtuals: true,
    },
    timestamps: true,
  },
);

// Add plugins that convert mongoose to JSON and enable pagination
aiSchema.plugin(toJSON, true); // ensure createdAt is included
aiSchema.plugin(paginate);

type Fields = mongoose.InferSchemaType<typeof aiSchema>;
export default mongoose.model<Fields, PaginatedModel<Fields>>('Ai', aiSchema);
