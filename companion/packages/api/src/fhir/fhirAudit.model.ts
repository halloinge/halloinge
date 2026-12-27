import mongoose from 'mongoose';

const fhirAuditEventSchema = new mongoose.Schema(
  {
    requestId: { type: String, required: true, index: true },
    action: { type: String, enum: ['R', 'C', 'U', 'D', 'E'], required: true },
    outcome: { type: String, enum: ['success', 'minor-failure', 'serious-failure'], required: true },
    requestor: { type: String, required: true, index: true },
    organization: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', index: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    resourceType: { type: String, required: true, index: true },
    resourceId: { type: String, index: true },
    query: { type: String, maxlength: 2000 },
    sourceAddress: { type: String, maxlength: 200 },
    recordedAt: { type: Date, required: true, default: Date.now, immutable: true },
  },
  {
    collection: 'fhirAuditEvents',
    timestamps: false,
  },
);

fhirAuditEventSchema.index({ organization: 1, recordedAt: -1 });
fhirAuditEventSchema.index({ patient: 1, recordedAt: -1 });

const FhirAuditEvent = mongoose.models.FhirAuditEvent || mongoose.model('FhirAuditEvent', fhirAuditEventSchema);

export default FhirAuditEvent;
