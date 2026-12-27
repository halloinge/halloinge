import mongoose from 'mongoose';
import type { Document, Model } from 'mongoose';
import { toJSON } from '@internetderdinge/api';

interface CalendarRRule {
  freq?: string;
  interval?: number;
  byweekday?: number[];
  dtstart?: Date;
  until?: Date;
  exclude?: Date[];
}

export interface DeviceCalendarDocument extends Document {
  name?: string;
  meta?: Record<string, unknown>;
  medication?: mongoose.Types.ObjectId;
  abdaMedication?: string;
  patient: mongoose.Types.ObjectId;
  rrule?: CalendarRRule;
  date: Date;
  timeCategory: string;
  intake?: { time?: Date; status?: string };
  caseNumber?: string;
  from?: Date;
  to?: Date;
  subTray?: string;
  batchNumber?: string;
  amount: number;
  emptyStomach?: boolean;
  instruction?: string;
  unit?: string;
  bake?: boolean;
  originalId?: mongoose.Types.ObjectId;
}

const deviceCalendarSchema = new mongoose.Schema<DeviceCalendarDocument>(
  {
    name: { type: String, trim: true },
    meta: { type: Object },
    medication: { type: mongoose.Schema.Types.ObjectId },
    abdaMedication: { type: String },
    patient: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    rrule: {
      freq: { type: String },
      interval: { type: Number },
      byweekday: [{ type: Number }],
      dtstart: { type: Date },
      until: { type: Date },
      exclude: [{ type: Date }],
    },
    date: { type: Date, required: true },
    timeCategory: { type: String, required: true, default: 'notSet' },
    intake: { time: { type: Date }, status: { type: String } },
    caseNumber: { type: String },
    from: { type: Date },
    to: { type: Date },
    subTray: { type: String },
    batchNumber: { type: String },
    amount: { type: Number, required: true, default: 1 },
    emptyStomach: { type: Boolean, default: false },
    instruction: { type: String },
    unit: { type: String },
    bake: { type: Boolean, default: false },
    originalId: { type: mongoose.Schema.Types.ObjectId },
  },
  {
    collection: 'calendars',
    timestamps: true,
    toObject: { virtuals: true },
    toJSON: { virtuals: true },
  }
);

deviceCalendarSchema.virtual('patientData', {
  ref: 'User',
  localField: 'patient',
  foreignField: '_id',
  justOne: true,
});

deviceCalendarSchema.virtual('medicationData', {
  ref: 'Abda',
  localField: 'abdaMedication',
  foreignField: 'PPN',
  justOne: true,
});

deviceCalendarSchema.virtual('localMedicationData', {
  ref: 'Medication',
  localField: 'medication',
  foreignField: '_id',
  justOne: true,
});

deviceCalendarSchema.plugin(toJSON);

const DeviceCalendar: Model<DeviceCalendarDocument> =
  (mongoose.models.Calendar as Model<DeviceCalendarDocument>) ||
  mongoose.model<DeviceCalendarDocument>('Calendar', deviceCalendarSchema);

export default DeviceCalendar;
