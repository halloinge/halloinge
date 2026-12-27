import mongoose from 'mongoose';
const schema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    organization: { type: mongoose.Schema.Types.ObjectId, required: true },
    device: { type: String, required: true },
    captureId: { type: String, required: true },
    title: { type: String, required: true, maxlength: 160 },
    text: { type: String, default: '', maxlength: 30_000 },
    image: { type: Buffer, required: true, select: false },
    size: { type: Number, required: true },
  },
  { timestamps: true }
);
schema.index({ patient: 1, organization: 1, captureId: 1 }, { unique: true });
export default mongoose.model('DocumentScan', schema);
