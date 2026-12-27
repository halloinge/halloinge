import mongoose from 'mongoose';

// Separate from app settings: credentials must never enter settings serialization.
const connectionSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, required: true },
    organization: { type: mongoose.Schema.Types.ObjectId, required: true },
    refreshCipher: { type: String, select: false },
    revision: { type: String, required: true },
    flowId: String,
  },
  { timestamps: true }
);
connectionSchema.index({ patient: 1, organization: 1 }, { unique: true });
const authorizationSchema = new mongoose.Schema({
  ticketHash: { type: String, required: true, unique: true },
  stateHash: { type: String, required: true, unique: true },
  patient: { type: mongoose.Schema.Types.ObjectId, required: true },
  organization: { type: mongoose.Schema.Types.ObjectId, required: true },
  verifierCipher: { type: String, required: true },
  stateCipher: { type: String, required: true },
  browserHash: String,
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});
type Connection = mongoose.InferSchemaType<typeof connectionSchema>;
export const SpotifyConnection =
  (mongoose.models.SpotifyConnection as mongoose.Model<Connection>) ||
  mongoose.model<Connection>('SpotifyConnection', connectionSchema);
type Authorization = mongoose.InferSchemaType<typeof authorizationSchema>;
export const SpotifyAuthorization =
  (mongoose.models.SpotifyAuthorization as mongoose.Model<Authorization>) ||
  mongoose.model<Authorization>('SpotifyAuthorization', authorizationSchema);
