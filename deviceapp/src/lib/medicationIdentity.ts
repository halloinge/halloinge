/** Text matching is deliberately conservative; it never establishes clinical equivalence. */
export function normalizeMedicationText(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("de")
    .trim()
    .replace(/\s+/gu, " ");
}

/** Preserve decimal points, units, ratios and combination separators. No dose conversion. */
export function normalizeStrength(value: string): string | null {
  const text = value
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[μµ]/gu, "u")
    .replace(/\bmcg\b/gu, "ug");
  if (
    !text ||
    !/\d/u.test(text) ||
    !/[a-z%]/u.test(text) ||
    /[^\da-z.,\s/+%()\-]/u.test(text)
  )
    return null;
  // Spaces inside numbers and grouped/ambiguous thousands must not silently change a dose.
  if (
    /\d\s+\d|\d[.,]\d*[.,]\d/u.test(text) ||
    /[1-9]\d*[.,]\d{3}(?!\d)/u.test(text)
  )
    return null;
  return text
    .replace(/\d+(?:[.,]\d+)?/gu, (number) => {
      const [whole, fraction] = number.replace(",", ".").split(".");
      const decimals = fraction?.replace(/0+$/u, "");
      return `${whole.replace(/^0+(?=\d)/u, "")}${decimals ? `.${decimals}` : ""}`;
    })
    .replace(/\s+/gu, "");
}

export function sameStrength(left: string, right: string) {
  const a = normalizeStrength(left),
    b = normalizeStrength(right);
  return a !== null && b !== null && a === b;
}

/** PZN-8, including leading zeros and modulo-11 check digit. */
export function validPzn(value: string) {
  return (
    /^\d{8}$/u.test(value) &&
    [...value.slice(0, 7)].reduce(
      (sum, digit, i) => sum + Number(digit) * (i + 1),
      0
    ) %
      11 ===
      Number(value[7])
  );
}
