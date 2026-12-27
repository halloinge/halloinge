import mongoose from 'mongoose';
import { toJSON } from '@internetderdinge/api';
import { DAILY_ROUTINE_KINDS } from '../apps/dailyRoutines.js';

const dailyRoutineResponseSchema = new mongoose.Schema(
  {
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    organization: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    device: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Device',
      required: true,
    },
    routineId: { type: String, trim: true, lowercase: true, required: true, maxlength: 36 },
    kind: { type: String, enum: DAILY_ROUTINE_KINDS, required: true },
    title: { type: String, trim: true, required: true, maxlength: 120 },
    prompt: { type: String, trim: true, required: true, maxlength: 320 },
    occurrenceDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    scheduledTime: { type: String, required: true, match: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
    timeZone: { type: String, trim: true, maxlength: 64, default: null },
    response: {
      id: { type: String, trim: true, lowercase: true, required: true, maxlength: 32 },
      label: { type: String, trim: true, required: true, maxlength: 80 },
    },
    respondedAt: { type: Date, required: true },
  },
  { collection: 'dailyRoutineResponses', timestamps: true }
);

dailyRoutineResponseSchema.index(
  { patient: 1, routineId: 1, occurrenceDate: 1 },
  { unique: true }
);
dailyRoutineResponseSchema.index({ patient: 1, respondedAt: -1 });
dailyRoutineResponseSchema.plugin((schema) => toJSON(schema, true));

export default mongoose.model('DailyRoutineResponse', dailyRoutineResponseSchema);
