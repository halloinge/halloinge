import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    device: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    patient: { type: String, required: true },
    organization: { type: String, required: true },
    credentialHash: { type: String, required: true },
    tokenHash: { type: String, required: true },
    lastSeenAt: Date,
    enabled: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.models.HomeAssistantRemote || mongoose.model('HomeAssistantRemote', schema);
