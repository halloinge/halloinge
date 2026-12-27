import { z } from "zod";
import { validPzn } from "./medicationIdentity.js";
export const rectSchema = z
  .object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().positive().max(1),
    h: z.number().positive().max(1),
  })
  .refine(
    (r) => r.x + r.w <= 1.001 && r.y + r.h <= 1.001,
    "Bereich liegt außerhalb des Bildes."
  );
export type Rect = z.infer<typeof rectSchema>;
const text = z.string().trim().min(1).max(120);
export const medicineSchema = z.object({
  id: text,
  name: text,
  strength: text,
  form: text,
  pzn: z
    .string()
    .refine(validPzn, "PZN muss 8 Stellen und eine gültige Prüfziffer haben.")
    .optional(),
});
export const zoneSchema = z.object({ id: text, label: text, rect: rectSchema });
export const configSchema = z
  .object({
    version: z.literal(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    person: z.string().max(100),
    medicines: z.array(medicineSchema).max(40),
    zones: z.array(zoneSchema).max(56),
    doses: z
      .array(
        z.object({
          medicineId: text,
          zoneId: text,
          units: z.number().min(0.5).max(20).multipleOf(0.5),
        })
      )
      .max(500),
  })
  .superRefine((c, ctx) => {
    for (const rows of [c.medicines, c.zones])
      if (new Set(rows.map((r) => r.id)).size !== rows.length)
        ctx.addIssue({ code: "custom", message: "IDs müssen eindeutig sein." });
    const pairs = new Set<string>();
    for (const d of c.doses) {
      const key = `${d.medicineId}:${d.zoneId}`;
      if (
        pairs.has(key) ||
        !c.medicines.some((m) => m.id === d.medicineId) ||
        !c.zones.some((z) => z.id === d.zoneId)
      )
        ctx.addIssue({
          code: "custom",
          message: "Doppelte oder ungültige Fachzuordnung.",
        });
      pairs.add(key);
    }
  });
export type Medicine = z.infer<typeof medicineSchema>;
export type Zone = z.infer<typeof zoneSchema>;
export type StationConfig = z.infer<typeof configSchema>;
export const packageSchema = z.object({
  sourceImage: z.number().int().min(0).max(2).optional(),
  name: z.string().max(120),
  strength: z.string().max(80),
  form: z.string().max(80),
  manufacturer: z.string().max(100),
  visibleText: z.string().max(500),
  confidence: z.number().min(0).max(1),
  readable: z.boolean(),
});
export const packageResultSchema = z.object({
  packages: z.array(packageSchema).max(8),
  note: z.string().max(400),
});
export type PackageReading = z.infer<typeof packageSchema>;
export function emptyConfig(): StationConfig {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
  return { version: 1, date, person: "", medicines: [], zones: [], doses: [] };
}
