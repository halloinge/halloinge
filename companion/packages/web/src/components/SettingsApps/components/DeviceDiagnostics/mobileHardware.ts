// Wire contract mirrored in the companion app; keep both normalizers in sync.
export type MobileSimSlot = {
  index: number | null;
  active: boolean;
  present: boolean | null;
  type: "physical" | "esim" | "unknown";
  removable: boolean | null;
  readable: boolean | null;
  operator: string | null;
};
export type MobileConnection = {
  operatorName: string | null;
  operatorCode: string | null;
  phoneNumbers: string[];
  signalPercent: number | null;
  signalRecent: boolean | null;
  technologies: string[];
};
export type MobileModem = {
  manufacturer: string | null;
  model: string | null;
  port: string | null;
  drivers: string[];
  state: number | null;
  lock: number | null;
  registration: number | null;
  connection?: MobileConnection;
  slotsKnown: boolean;
  slots: MobileSimSlot[];
};
export type MobileHardware = {
  status: "available" | "error";
  checkedAt: string | null;
  manufacturer: string | null;
  product: string | null;
  serviceTag: string | null;
  radioEnabled: boolean | null;
  modems: MobileModem[];
};

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const text = (v: unknown) => typeof v === "string" ? v.trim().slice(0, 160) || null : null;
const bool = (v: unknown) => typeof v === "boolean" ? v : null;
const integer = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;

export function normalizeMobileHardware(value: unknown): MobileHardware | null {
  const v = record(value);
  if (v.status !== "available" && v.status !== "error") return null;
  return {
    status: v.status,
    checkedAt: typeof v.checkedAt === "string" && Number.isFinite(Date.parse(v.checkedAt)) ? v.checkedAt : null,
    manufacturer: text(v.manufacturer), product: text(v.product), serviceTag: text(v.serviceTag),
    radioEnabled: bool(v.radioEnabled),
    modems: v.status === "available" && Array.isArray(v.modems) ? v.modems.slice(0, 8).map(value => {
      const m = record(value);
      const c = record(m.connection);
      return {
        manufacturer: text(m.manufacturer), model: text(m.model), port: text(m.port),
        drivers: Array.isArray(m.drivers) ? m.drivers.slice(0, 8).map(text).filter((s): s is string => s !== null) : [],
        state: integer(m.state, -1, 11), lock: integer(m.lock, 0, 16), registration: integer(m.registration, 0, 11),
        ...(m.connection && typeof m.connection === "object" && !Array.isArray(m.connection) ? {
          connection: {
            operatorName: text(c.operatorName), operatorCode: text(c.operatorCode),
            phoneNumbers: Array.isArray(c.phoneNumbers) ? [...new Set(c.phoneNumbers.slice(0, 8).map(text).filter((s): s is string => s !== null))] : [],
            signalPercent: integer(c.signalPercent, 0, 100), signalRecent: bool(c.signalRecent),
            technologies: Array.isArray(c.technologies) ? c.technologies.slice(0, 17).map(text).filter((s): s is string => s !== null) : [],
          },
        } : {}),
        slotsKnown: m.slotsKnown === true,
        slots: Array.isArray(m.slots) ? m.slots.slice(0, 8).map(value => {
          const s = record(value);
          return {
            index: integer(s.index, 1, 8), active: s.active === true, present: bool(s.present),
            type: s.type === "physical" || s.type === "esim" ? s.type : "unknown",
            removable: bool(s.removable), readable: s.present === true ? bool(s.readable) : null,
            operator: text(s.operator),
          };
        }) : [],
      };
    }) : [],
  };
}
