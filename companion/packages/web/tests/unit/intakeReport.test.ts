import { describe, expect, it } from "vitest";
import {
  dateLabel,
  cameraIntakeStatus,
  feedbackIntakeStatus,
  metric,
  pipelineTimings,
  type IntakeDiagnostics,
  transcriptText,
  type IntakeRecord,
} from "../../src/components/SettingsApps/components/MedicationIntakeDetection/intakeReportModel";

describe("intake report display", () => {
  it("shows explicit self-report independently of a negative camera result", () => {
    const entry = {
      analysis: { tookMedication: false },
      feedback: { status: "completed", reportedIntake: "taken", conclusion: "Bereits genommen" },
    } as IntakeRecord;
    expect(cameraIntakeStatus(entry).label).toBe("Per Kamera nicht bestätigt");
    expect(feedbackIntakeStatus(entry)?.label).toBe("Mündlich bestätigt");
    entry.feedback!.reportedIntake = "not_taken";
    expect(feedbackIntakeStatus(entry)?.label).toBe("Laut Rückmeldung nicht eingenommen");
    entry.feedback!.status = "interrupted";
    expect(feedbackIntakeStatus(entry)?.label).toBe("Rückmeldung unvollständig");
  });
  it("does not turn legacy summaries or completed but unclear conversations into confirmed intake", () => {
    const entry = { feedback: { status: "completed", conclusion: "Einnahme wurde bestätigt" } } as IntakeRecord;
    expect(feedbackIntakeStatus(entry)?.label).toBe("Gesprächsrückmeldung vorhanden");
    entry.feedback!.reportedIntake = "unclear";
    expect(feedbackIntakeStatus(entry)?.label).toBe("Einnahme laut Rückmeldung unklar");
    expect(feedbackIntakeStatus({} as IntakeRecord)).toBeNull();
  });
  it("distinguishes technical failure and missing removal from a camera decision", () => {
    for (const problem of ["analysis_failed", "person_not_detected", "camera_unavailable", "interrupted"])
      expect(cameraIntakeStatus({ problem } as IntakeRecord).label).toBe("Kamera nicht auswertbar");
    expect(cameraIntakeStatus({ problem: "no_cup" } as IntakeRecord).label).toBe("Keine Becherentnahme gemeldet");
  });
  it("keeps failed and zero-duration timings but excludes legacy and invalid entries", () => {
    const logs = [
      { details: { timingStage: "YOLO", durationMs: 0, success: false } },
      { details: { timingStage: "DeepAI", durationMs: 500 } },
      { details: { durationMs: 20 } },
      { details: { timingStage: "YOLO", durationMs: NaN } },
      { details: { timingStage: "YOLO", durationMs: -1 } },
    ];
    expect(pipelineTimings({ logs } as IntakeDiagnostics)).toEqual(logs.slice(0, 2));
    expect(pipelineTimings()).toEqual([]);
  });
  it("distinguishes missing results from a measured zero", () => {
    expect(metric(0, " %")).toBe("0 %");
    expect(metric(undefined, " %")).toBe("–");
    expect(metric(null)).toBe("–");
    expect(metric(NaN)).toBe("–");
    expect(dateLabel("invalid")).toBe("–");
  });
  it("exports every conversation turn with roles, paragraphs and the conclusion", () => {
    const transcript = Array.from({ length: 100 }, (_, index) => ({
      role: index % 2 ? ("user" as const) : ("assistant" as const),
      text: `Beitrag ${index}\nZweiter Absatz`,
    }));
    const entry: IntakeRecord = {
      key: "test",
      isTest: true,
      scheduledAt: "2026-09-06T10:00:00Z",
      feedback: {
        completedAt: "2026-09-06T10:05:00Z",
        status: "completed",
        conclusion: "Test beendet",
        transcript,
      },
    };
    const text = transcriptText(entry);
    expect(text).toContain("Testlauf");
    expect(text).toContain("1. Assistent:\nBeitrag 0\nZweiter Absatz");
    expect(text).toContain("100. Patient:in:\nBeitrag 99\nZweiter Absatz");
    expect(text).toContain("Abschluss:\nTest beendet");
  });
});
