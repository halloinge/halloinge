import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  collectIntakeReport, intakeColumns, intakeExportRow, intakeSummary,
  reportRange, type ExportIntake,
} from "../../src/components/SettingsApps/components/MedicationIntakeDetection/intakeExportModel";
import { createIntakeWorkbook } from "../../src/components/SettingsApps/components/MedicationIntakeDetection/intakeWorkbook";

const entry: ExportIntake = {
  key: "event-1", scheduledAt: "2026-10-15T06:00:00Z", names: ["=1+1", "Medikament Ä"],
  cupRemovedAt: "2026-10-15T06:05:00Z",
  analysis: { runId: "run-1", completedAt: "2026-10-15T06:06:00Z", tookMedication: false,
    probability: 0, reason: "Nicht bestätigt", frameCount: 0 },
  feedback: { status: "completed", reportedIntake: "taken", conclusion: "Bereits genommen",
    completedAt: "2026-10-15T06:07:00Z", transcript: [{ role: "assistant", text: "Rückfrage?" }, { role: "user", text: '=HYPERLINK("https://example.com")\nZweite Zeile' }] },
};
describe("patient intake export", () => {
  it("uses inclusive Berlin calendar days across both DST changes", () => {
    expect(reportRange("2026-03-29", "2026-03-29")).toEqual({ from: "2026-03-28T23:00:00.000Z", to: "2026-03-29T22:00:00.000Z" });
    expect(reportRange("2026-10-25", "2026-10-25")).toEqual({ from: "2026-10-24T22:00:00.000Z", to: "2026-10-25T23:00:00.000Z" });
    expect(reportRange("2026-02-30", "2026-03-01")).toBeNull();
    expect(reportRange("2026-10-16", "2026-10-15")).toBeNull();
    expect(reportRange("", "2026-10-15")).toBeNull();
  });
  it("keeps missing data, measured zeros, camera decisions and self-reports distinct", () => {
    const row = Object.fromEntries(intakeColumns.map((name, index) => [name, intakeExportRow("patient-a", entry, "Erika Mustermann")[index]]));
    expect(row["KI-Wahrscheinlichkeit (%)"]).toBe(0);
    expect(row["Bildanzahl"]).toBe(0);
    expect(row["Mundkontakt beobachtet"]).toBe("not_recorded");
    expect(row["Kameraergebnis"]).toBe("Per Kamera nicht bestätigt");
    expect(row["Selbstauskunft (strukturiert)"]).toBe("taken");
    expect(row["Abweichung Auslösesignal vom Plan (Minuten)"]).toBe(5);
    expect(intakeSummary([entry, { key: "missing", scheduledAt: entry.scheduledAt },
      { ...entry, isTest: true, problem: "camera_unavailable", feedback: { ...entry.feedback!, status: "interrupted" } }]))
      .toEqual({ total: 3, cameraConfirmed: 0, reportedTaken: 1, conversations: 2, technicalProblems: 1, tests: 1 });
  });
  it("collects more than 200 entries and propagates the first page cutoff", async () => {
    const calls: unknown[] = [];
    const entries = await collectIntakeReport(async pagination => {
      calls.push(pagination);
      const offset = Number(pagination.cursor || 0);
      return { results: Array.from({ length: offset === 200 ? 5 : 100 }, (_, i) => ({ ...entry, key: String(offset + i) })),
        nextCursor: offset === 200 ? null : String(offset + 100), asOf: "2026-10-15T08:00:00Z" };
    });
    expect(entries).toHaveLength(205);
    expect(calls[1]).toEqual({ cursor: "100", asOf: "2026-10-15T08:00:00Z" });
    await expect(collectIntakeReport(async () => ({ results: [], nextCursor: "same", asOf: "now" }))).rejects.toThrow("Wiederholte");
    let count = 0;
    await expect(collectIntakeReport(async () => {
      if (count++) throw new Error("offline");
      return { results: [entry], nextCursor: "next", asOf: "now" };
    })).rejects.toThrow("offline");
  });
  it("round-trips an XLSX with one sheet and a formatted dialogue cell, typed values and literal formula-like text", async () => {
    const bytes = await createIntakeWorkbook("patient-a", [entry], "Erika Mustermann");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(["Einnahmen"]);
    const intakes = workbook.getWorksheet("Einnahmen")!;
    expect(intakes.columnCount).toBe(intakeColumns.length + 1);
    expect(intakes.getCell("A2").value).toBe("patient-a");
    expect(intakes.getCell("B1").value).toBe("Patientenname");
    expect(intakes.getCell("B2").value).toBe("Erika Mustermann");
    expect(intakes.getRow(1).values).not.toContain("KI-Modell");
    expect(intakes.getCell("E2").value).toEqual(new Date(entry.scheduledAt));
    expect(intakes.getCell("F2").value).toBe("=1+1\nMedikament Ä");
    expect(intakes.getCell("L2").value).toBe(0);
    const dialogue = intakes.getRow(2).getCell(intakeColumns.length + 1);
    expect(dialogue.value).toBe('Avatar:\nRückfrage?\n\nPatient:in:\n=HYPERLINK("https://example.com")\nZweite Zeile');
    expect(dialogue.type).toBe(ExcelJS.ValueType.String);
    expect(dialogue.alignment.wrapText).toBe(true);
    expect(intakes.views[0].state).toBe("frozen");
  });
  it("preserves the layout, typed cells, filter range and literal text across multiple rows", async () => {
    const started = Date.now();
    const text = '  <f>1+1</f> & "Ä" 😀  ';
    const rows = Array.from({ length: 10 }, (_, i) => ({
      ...entry, key: String(i), isTest: i === 9, names: [text],
    }));
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await createIntakeWorkbook("patient-a", rows, "Erika"));
    expect(workbook.created.getTime()).toBeGreaterThanOrEqual(started - 1000);
    const sheet = workbook.worksheets[0];
    const end = sheet.getRow(1).getCell(intakeColumns.length + 1).address.slice(0, -1);
    expect(sheet.autoFilter).toBe(`A1:${end}11`);
    expect(sheet.rowCount).toBe(11);
    expect(sheet.getCell("A1").note).toBeTruthy();
    expect(sheet.getCell("A1").font.bold).toBe(true);
    expect(sheet.getCell("C11").value).toBe("9");
    expect(sheet.getCell("D2").value).toBe(false);
    expect(sheet.getCell("D11").value).toBe(true);
    expect(sheet.getCell("E11").value).toEqual(new Date(entry.scheduledAt));
    expect(sheet.getCell("F11").value).toBe(text);
    expect(sheet.getCell("J11").numFmt).toBe("0.00");
    expect(sheet.getCell(`${end}11`).alignment.wrapText).toBe(true);
  });
  it("exports only headers for an empty period", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await createIntakeWorkbook("patient-a", [], ""));
    expect(workbook.worksheets[0].rowCount).toBe(1);
    expect(workbook.worksheets[0].getRow(1).values).toContain("Dialog");
  });
  it("keeps missing dialogues explicit and rejects combined text beyond Excel's cell limit", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await createIntakeWorkbook("patient-a", [{ ...entry, feedback: undefined }], ""));
    expect(workbook.getWorksheet("Einnahmen")!.getCell("B2").value).toBe("not_recorded");
    expect(workbook.getWorksheet("Einnahmen")!.getRow(2).getCell(intakeColumns.length + 1).value).toBe("not_recorded");
    await expect(createIntakeWorkbook("patient-a", [{ ...entry, feedback: {
      ...entry.feedback!, transcript: [{ role: "assistant", text: "a".repeat(20000) }, { role: "user", text: "b".repeat(20000) }],
    } }], "Erika Mustermann")).rejects.toThrow("32.767");
  });
});

it("exports Puck provenance without describing movement as confirmed removal", () => {
  const entry: any = { key: "puck-dose", scheduledAt: "2026-10-22T06:00:00Z", triggerSource: "puck", trigger: { kind: "motion" }, cupRemovedAt: "2026-10-22T06:05:00Z" };
  const values = intakeExportRow("patient", entry, "Erika");
  expect(values).toHaveLength(intakeColumns.length);
  expect(values[intakeColumns.indexOf("Auslöser")]).toBe("Puck.js Bewegung");
});
