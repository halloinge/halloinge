import mongoose from 'mongoose';

// A scheduled greeting must never enter the shared album or its download endpoints.
const schema = new mongoose.Schema({
  organization: { type: mongoose.Schema.Types.ObjectId, required: true },
  patient: { type: mongoose.Schema.Types.ObjectId, required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, required: true },
  sendAt: { type: Date, required: true },
  contentType: { type: String, enum: ['video/webm', 'video/mp4'], required: true },
  size: { type: Number, required: true },
  data: { type: Buffer, required: true, select: false },
});
schema.index({ organization: 1, patient: 1, sender: 1, sendAt: -1 });
export default mongoose.model('VideoGreeting', schema);
