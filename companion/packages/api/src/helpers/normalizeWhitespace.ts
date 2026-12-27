export function normalizeWhitespace(value: string): string {
  // eslint-disable-next-line no-control-regex -- Replace ASCII controls in external text with spaces between words.
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}
