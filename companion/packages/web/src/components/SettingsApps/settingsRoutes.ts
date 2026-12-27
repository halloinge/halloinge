/** Keep bookmarked settings URLs working after grouping device controls. */
export function canonicalSettingsEntry(entry: string | undefined): string | undefined {
  switch (entry) {
    case "devices": return "audio";
    case "camera":
    case "brightness": return "display";
    default: return entry;
  }
}
