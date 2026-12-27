import DailyRoutineResponse from './dailyRoutineResponse.model.js';
import type { DailyRoutineKind } from '../apps/dailyRoutines.js';

export interface DailyRoutineResponseInput {
  patient: string;
  organization: string;
  device: string;
  routineId: string;
  kind: DailyRoutineKind;
  title: string;
  prompt: string;
  occurrenceDate: string;
  scheduledTime: string;
  timeZone: string | null;
  response: { id: string; label: string };
  respondedAt: string;
}

function responseFor(entry: any) {
  return {
    id: String(entry.id || entry._id),
    routineId: String(entry.routineId),
    kind: entry.kind,
    title: entry.title,
    prompt: entry.prompt,
    occurrenceDate: entry.occurrenceDate,
    scheduledTime: entry.scheduledTime,
    timeZone: entry.timeZone || null,
    response: {
      id: entry.response.id,
      label: entry.response.label,
    },
    respondedAt: new Date(entry.respondedAt).toISOString(),
  };
}

export async function record(input: DailyRoutineResponseInput) {
  const entry = await DailyRoutineResponse.findOneAndUpdate(
    {
      patient: input.patient,
      routineId: input.routineId.toLowerCase(),
      occurrenceDate: input.occurrenceDate,
    },
    {
      $setOnInsert: {
        ...input,
        routineId: input.routineId.toLowerCase(),
        response: {
          id: input.response.id.toLowerCase(),
          label: input.response.label,
        },
        respondedAt: new Date(input.respondedAt),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
  );
  return responseFor(entry);
}

export async function listForPatient({ patient, limit }: { patient: string; limit: number }) {
  const entries = await DailyRoutineResponse.find({ patient })
    .sort({ respondedAt: -1 })
    .limit(Math.max(1, Math.min(200, Math.round(limit))))
    .lean();
  return entries.map(responseFor);
}
