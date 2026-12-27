import type { Plugin } from "vite";
import { intakeColumns } from "./src/components/SettingsApps/components/MedicationIntakeDetection/intakeColumns";

// ExcelJS generates the fixed parts at build time. Only the data rows depend
// on the selected patient and those stay entirely in the browser.
async function createTemplate() {
  const { default: ExcelJS } = await import("exceljs");
  const { default: JSZip } = await import("jszip");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "AvatarMediKi";
  // Keep the template deterministic. Write the actual export time in the browser.
  workbook.created = workbook.modified = new Date(0);
  const headers = [...intakeColumns, "Dialog"];
  const sheet = workbook.addWorksheet("Einnahmen", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = headers.map(header => ({ header, width: header === "Dialog" ? 80 : Math.min(45, Math.max(22, header.length)) }));
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF235D66" } };
  sheet.getRow(1).height = 42;
  sheet.getRow(1).alignment = { wrapText: true, vertical: "middle" };
  headers.forEach((header, index) => {
    if (header.includes("(UTC)")) sheet.getColumn(index + 1).numFmt = 'yyyy-mm-dd hh:mm:ss';
    if (header.includes("Minuten") || header.includes("Sekunden") || header.includes("(%)"))
      sheet.getColumn(index + 1).numFmt = '0.00';
  });
  // One sample row lets ExcelJS assign style IDs, including numeric formats.
  sheet.addRow(headers.map(() => 0)).alignment = { wrapText: true, vertical: "top" };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 2, column: headers.length } };
  sheet.getCell("A1").note = "Patienten-ID aus der Companion-App. Keine unabhängige Ground Truth. Fehlende Werte: not_recorded; none_recorded = kein Problem protokolliert. Zeiten in UTC. Jede Zeile bezieht sich auf ein gespeichertes Beobachtungsereignis, nicht auf alle vorgesehenen Dosen. Kameraergebnis und Selbstauskunft sind getrennt. Einzelne Gesprächsbeiträge haben keine gespeicherten Zeitstempel.";

  const zip = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
  const files: Record<string, string> = {};
  for (const file of Object.values(zip.files)) {
    if (!file.dir) files[file.name] = await file.async("string");
  }
  files["docProps/core.xml"] = files["docProps/core.xml"].replaceAll("1970-01-01T00:00:00Z", "{{exportedAt}}");
  const sheetPath = "xl/worksheets/sheet1.xml";
  const xml = files[sheetPath];
  delete files[sheetPath];
  const sample = xml.match(/<row r="2"[^>]*>.*?<\/row>/s)?.[0];
  const cells = Array.from((sample || "").matchAll(/<c r="([A-Z]+)2" s="(\d+)"/g),
    ([, column, style]) => ({ column, style }));
  const range = `A1:${cells.at(-1)?.column}2`;
  if (!sample || cells.length !== headers.length || xml.split(range).length !== 3) {
    throw new Error("Unexpected ExcelJS intake worksheet layout");
  }
  const [before, after] = xml.split(sample);
  return { files, sheetPath, before, after, range, cells };
}

export function intakeTemplatePlugin(): Plugin {
  const id = "virtual:intake-template";
  return {
    name: "intake-template",
    resolveId(source) {
      if (source === id) return "\0" + id;
    },
    async load(source) {
      if (source === "\0" + id) {
        return `export default ${JSON.stringify(await createTemplate())};`;
      }
    },
  };
}
