export type SmsMessage = { id: string; sender: string; text: string; receivedAt: string | null; truncated: boolean };
export type SmsInbox = { status: "available" | "unavailable" | "error"; checkedAt: string | null; total: number; messages: SmsMessage[] };

export function normalizeSmsInbox(value: unknown): SmsInbox | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (!["available", "unavailable", "error"].includes(String(input.status)) || !Array.isArray(input.messages)) return null;
  const messages: SmsMessage[] = [];
  const ids = new Set<string>();
  for (const entry of input.messages.slice(0, 20)) {
    if (!entry || typeof entry !== "object" || typeof entry.id !== "string" || !/^[a-f0-9]{64}$/.test(entry.id) || ids.has(entry.id) || typeof entry.text !== "string" || typeof entry.sender !== "string") continue;
    ids.add(entry.id);
    messages.push({ id: entry.id, sender: entry.sender.slice(0, 160), text: entry.text.slice(0, 8192),
      receivedAt: typeof entry.receivedAt === "string" && Number.isFinite(Date.parse(entry.receivedAt)) ? entry.receivedAt : null,
      truncated: entry.truncated === true || entry.text.length > 8192 });
  }
  return { status: input.status as SmsInbox["status"], messages,
    checkedAt: typeof input.checkedAt === "string" && Number.isFinite(Date.parse(input.checkedAt)) ? input.checkedAt : null,
    total: typeof input.total === "number" && Number.isInteger(input.total) && input.total >= messages.length ? Math.min(100, input.total) : messages.length };
}
