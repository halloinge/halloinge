// Each occurrence has one identity across polling and device restarts.
import { createHash } from 'node:crypto';
export function intakeOccurrenceKey(externalPatient: string, scheduledAt: string) {
  return createHash('sha256').update(`${externalPatient}:${scheduledAt}`).digest('hex');
}
