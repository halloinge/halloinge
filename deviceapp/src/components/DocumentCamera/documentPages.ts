/** Bounded pages preserve every character, including unusually long words. */
export function documentPages(text: string, limit = 260): string[] {
  const pages: string[] = [];
  let remaining = text;
  while (remaining.length) {
    let end = Math.min(limit, remaining.length);
    if (end < remaining.length) {
      const space = remaining.lastIndexOf(" ", end);
      const line = remaining.lastIndexOf("\n", end);
      const boundary = Math.max(space, line);
      if (boundary > limit / 2) end = boundary + 1;
    }
    pages.push(remaining.slice(0, end));
    remaining = remaining.slice(end);
  }
  return pages.length ? pages : [""];
}
export function documentCaptureRegion(
  width: number,
  height: number,
  documentOnly: boolean
) {
  const h = documentOnly ? height * 0.9 : height;
  const w = documentOnly ? Math.min(width * 0.9, h / Math.sqrt(2)) : width;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

/** Layout-aware pagination: account for explicit newlines and wrapped words. */
export function layoutDocumentPages(
  text: string,
  width: number,
  maxLines: number,
  measure: (text: string) => number
): string[] {
  const pages: string[] = [];
  let page = "",
    line = "",
    lines = 1;
  const nextLine = () => {
    line = "";
    if (lines >= maxLines) {
      pages.push(page);
      page = "";
      lines = 1;
    } else lines++;
  };
  for (const token of text.match(/\n|[^\S\n]+|[^\s]+/gu) || []) {
    if (token === "\n") {
      page += token;
      nextLine();
      continue;
    }
    if (measure(line + token) <= width) {
      page += token;
      line += token;
      continue;
    }
    if (line) nextLine();
    if (measure(token) <= width) {
      page += token;
      line = token;
      continue;
    }
    for (const char of token) {
      if (line && measure(line + char) > width) nextLine();
      page += char;
      line += char;
    }
  }
  if (page || !pages.length) pages.push(page);
  return pages;
}
