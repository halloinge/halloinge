export type CallContact = {
  id: string;
  kind: "memo" | "phone";
  name: string;
  image?: string;
};

export function normalizedCallContacts(value: unknown): CallContact[] {
  if (!Array.isArray(value)) return [];
  const known = new Set<string>();
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const contact = entry as Record<string, unknown>;
    const id = typeof contact.id === "string" ? contact.id.trim() : "";
    const name = typeof contact.name === "string" ? contact.name.trim() : "";
    if (!id || !name || known.has(id)) return [];
    known.add(id);
    const image =
      typeof contact.image === "string" ? contact.image.trim() : "";
    const kind = contact.kind === "phone" ? "phone" : "memo";
    return [{ id, kind, name, ...(image ? { image } : {}) }];
  });
}

/**
 * Demo contacts remain available for the scanner's local call preview. Real
 * calls use the contacts configured in the companion app instead.
 */
export const CALL_CONTACTS: readonly CallContact[] = [
  {
    id: "robert",
    kind: "memo",
    name: "Robert",
    image: "/call-contacts/placeholder.svg",
  },
  {
    id: "gudrun",
    kind: "memo",
    name: "Gudrun",
    image: "/call-contacts/placeholder.svg",
  },
  {
    id: "ingrid",
    kind: "memo",
    name: "Ingrid",
    image: "/call-contacts/placeholder.svg",
  },
  {
    id: "waldtraud",
    kind: "memo",
    name: "Waldtraud",
    image: "/call-contacts/placeholder.svg",
  },
];

export function findCallContact(
  id: string,
  contacts: readonly CallContact[] = CALL_CONTACTS
) {
  return contacts.find((contact) => contact.id === id);
}

export function callContactFromSignal(
  id: string,
  name?: string,
  contacts: readonly CallContact[] = []
): CallContact {
  return (
    findCallContact(id, contacts) || {
      id,
      kind: "memo",
      name: name?.trim() || "Unbekannter Kontakt",
    }
  );
}
