import JSZip from "jszip";
import template from "virtual:intake-template";
import {
  formatIntakeDialogue, intakeExportRow, type ExportIntake, type ReportCell,
} from "./intakeExportModel";

function cellXml(value: ReportCell, index: number, row: number) {
  const { column, style } = template.cells[index];
  const cell = `<c r="${column}${row}" s="${style}"`;
  if (typeof value === "boolean") return `${cell} t="b"><v>${Number(value)}</v></c>`;
  if (value instanceof Date || typeof value === "number") {
    // Excel's 1900 date system counts fractional days, with no timezone.
    const number = value instanceof Date ? value.getTime() / 86400000 + 25569 : value;
    return `${cell}><v>${number}</v></c>`;
  }
  if (value.length > 32767) {
    throw new Error("Ein Text überschreitet die Excel-Zellgrenze von 32.767 Zeichen. Export wurde nicht gekürzt.");
  }
  // Inline strings cannot become formulas or hyperlinks, even if they start with "=".
  const text = value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\r", "&#13;");
  return `${cell} t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
}

export async function createIntakeWorkbook(patientId: string, entries: ExportIntake[], patientName: string) {
  if (entries.length > 1048575) throw new Error("Zu viele Zeilen für Excel. Bitte den Zeitraum verkleinern.");
  const { files, sheetPath, before, after, range } = template;
  const fullRange = range.slice(0, -1) + (entries.length + 1);
  const rows = entries.map((entry, index) => {
    const row = index + 2;
    const values = [...intakeExportRow(patientId, entry, patientName), formatIntakeDialogue(entry)];
    const cells = values.map((value, i) => cellXml(value, i, row)).join("");
    return `<row r="${row}">${cells}</row>`;
  });
  const zip = new JSZip();
  const exportedAt = new Date().toISOString();
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, path === "docProps/core.xml" ? content.replaceAll("{{exportedAt}}", exportedAt) : content);
  }
  zip.file(sheetPath, before.replace(range, fullRange) + rows.join("") + after.replace(range, fullRange));
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
