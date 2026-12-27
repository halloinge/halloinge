import { validPzn } from "@/lib/medicationIdentity";

/** German PZN in Code 39, GS1 NTIN, or IFA PPN. Never search serial/lot text for numbers. */
export function pznFromBarcode(raw: string, format: string): string | null {
  if (format === "Code39" || format === "PZN") {
    const match = /^-(\d{8})$/u.exec(raw);
    return match && validPzn(match[1]) ? match[1] : null;
  }
  if (!format.startsWith("DataMatrix")) return null;
  const value = raw.replace(/^\]d[12]/u, "");
  if (value.startsWith("[)>\x1e06\x1d") && value.endsWith("\x1e\x04")) {
    const ppns = value
      .slice(7, -2)
      .split("\x1d")
      .filter((v) => v.startsWith("9N"));
    if (ppns.length !== 1 || !/^9N11\d{10}$/u.test(ppns[0])) return null;
    const ppn = ppns[0].slice(2),
      pzn = ppn.slice(2, 10);
    // IFA check-digit specification: ASCII value weighted 2,3,..., modulo 97.
    const checksum =
      [...ppn.slice(0, -2)].reduce(
        (sum, c, i) => sum + c.charCodeAt(0) * (i + 2),
        0
      ) % 97;
    return validPzn(pzn) && checksum === Number(ppn.slice(-2)) ? pzn : null;
  }
  // Parse known GS1 fields from boundaries. Variable-length lot/serial fields end at GS.
  let rest = value,
    product: string | null = null;
  while (rest.length) {
    if (rest[0] === "\x1d") {
      rest = rest.slice(1);
      continue;
    }
    const ai = rest.slice(0, 2);
    if (ai === "01" || ai === "17" || ai === "11") {
      const n = ai === "01" ? 14 : 6,
        field = rest.slice(2, n + 2);
      if (field.length !== n || !/^\d+$/u.test(field)) return null;
      if (ai === "01") {
        if (product !== null) return null;
        product = field;
      }
      rest = rest.slice(n + 2);
    } else if (ai === "10" || ai === "21") {
      const end = rest.indexOf("\x1d", 2);
      const field = rest.slice(2, end < 0 ? undefined : end);
      if (!field.length || field.length > 20) return null;
      rest = end < 0 ? "" : rest.slice(end + 1);
    } else return null;
  }
  if (!product || !/^04150\d{9}$/u.test(product)) return null;
  const checksum =
    (10 -
      ([...product.slice(0, -1)].reduce(
        (sum, c, i) => sum + Number(c) * (i % 2 === 0 ? 3 : 1),
        0
      ) %
        10)) %
    10;
  const pzn = product.slice(5, 13);
  return checksum === Number(product[13]) && validPzn(pzn) ? pzn : null;
}
