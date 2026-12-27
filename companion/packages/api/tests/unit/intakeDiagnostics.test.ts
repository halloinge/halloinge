import { describe, expect, it } from 'vitest';
import { buildIntakeDiagnostics } from '../../../../../deviceapp/src/components/MedicationIntake/intakeDiagnostics';
import { intakeDiagnosticsSchema } from '../../src/devices/intakeDiagnostics.schema.js';

// The device payload must survive the companion's actual request validation.
describe('intake recognition diagnostics contract', () => {
  it('preserves every frame and log, zero scores and the complete verification without copying footage', () => {
    const timestamp = '2026-09-06T10:00:00.000Z';
    const logs = Array.from({ length: 180 }, (_, i) => ({
      id: `log-${i}`,
      timestamp,
      stage: 'YOLO',
      message: `Batch ${i}`,
      level: 'info' as const,
      details: { timingStage: 'YOLO', durationMs: 125, serverMs: 100, inferenceMs: 60, success: true },
    }));
    const diagnostics = buildIntakeDiagnostics({
      runId: 'run-1',
      startedAt: Date.now(),
      timestamps: [timestamp, timestamp, timestamp],
      algorithm: { sampleIntervalMs: 100 },
      logs,
      analysis: [{ detections: [{ image: 'must-not-be-copied' }] }, { error: 'YOLO unavailable' }],
      scores: [{ frameIndex: 0, score: 0, temporalScore: 0 } as any],
      selectedIndices: [0],
      result: {
        probability: 0,
        tookMedication: false,
        evidence: ['Kein Mundkontakt'],
        secret: 'must-not-be-copied',
        aiUsage: { model: 'test-model', totalTokens: 20, cost: { totalUsd: 0.0001 } },
      },
    });
    const parsed = intakeDiagnosticsSchema.parse(diagnostics);
    expect(parsed).toEqual(diagnostics);
    expect(diagnostics.logs).toHaveLength(180);
    expect(diagnostics.frames).toHaveLength(3);
    expect(diagnostics.frames[0]).toMatchObject({ selectedForEvidence: true, score: { score: 0 }, detectionCount: 1 });
    expect(diagnostics.frames[1].error).toBe('YOLO unavailable');
    expect(diagnostics.frames[2]).toMatchObject({ detectionCount: null, score: null });
    expect(diagnostics.result).toMatchObject({ probability: 0, tookMedication: false, totalTokens: 20, totalUsd: 0.0001 });
    expect(JSON.stringify(diagnostics)).not.toContain('must-not-be-copied');
    logs.push({ ...logs[0], id: 'next-run' });
    expect(diagnostics.logs).toHaveLength(180);
  });
  it('accepts failure diagnostics without inventing an analysis result', () => {
    const diagnostics = buildIntakeDiagnostics({
      runId: 'failed-run',
      startedAt: Date.now(),
      timestamps: [],
      algorithm: {},
      result: null,
      logs: [],
      analysis: [],
      scores: [],
      selectedIndices: [],
    });
    expect(intakeDiagnosticsSchema.parse(diagnostics)).toEqual(diagnostics);
    expect(diagnostics.result).toEqual({});
    expect(diagnostics.frames).toEqual([]);
  });
});
