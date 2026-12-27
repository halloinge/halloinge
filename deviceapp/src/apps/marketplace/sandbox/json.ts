// Limit the tree before serializing it. Native JSON.stringify can overflow on
// very deeply nested values and no structured-clone types belong in the RPC.
export function validJson(value: unknown, limit: number) {
  function valid(item: unknown, depth: number): boolean {
    if (depth > 16) return false;
    if (item === null || typeof item === "boolean" || typeof item === "string") return true;
    if (typeof item === "number") return Number.isFinite(item);
    if (Array.isArray(item)) return item.every(entry => valid(entry, depth + 1));
    return typeof item === "object" && Object.getPrototypeOf(item) === Object.prototype &&
      Object.entries(item).every(([key, entry]) =>
        !["__proto__", "prototype", "constructor"].includes(key) && !key.startsWith("$") &&
        !key.includes(".") && valid(entry, depth + 1));
  }
  return valid(value, 0) && new TextEncoder().encode(JSON.stringify(value)).length <= limit;
}
