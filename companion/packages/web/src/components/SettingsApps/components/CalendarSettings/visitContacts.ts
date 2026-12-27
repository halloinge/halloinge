export type VisitContact = { value: string; label: string; image?: string };

export function visitContacts(contacts: unknown): VisitContact[] {
  if (!Array.isArray(contacts)) return [];
  return contacts.flatMap((contact) => {
    if (!contact || typeof contact.id !== "string" || !contact.id ||
        typeof contact.name !== "string" || !contact.name.trim()) return [];
    const image = typeof contact.image === "string" &&
      /^data:image\/(jpeg|png|webp|gif|avif);base64,/i.test(contact.image)
      ? contact.image : undefined;
    return [{ value: contact.id, label: contact.name.trim(), image }];
  });
}
