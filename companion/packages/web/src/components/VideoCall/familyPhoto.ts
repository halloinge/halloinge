export type FamilyPhoto = { image: string; question: string; answer: string };
export function readFamilyPhoto(raw: unknown): FamilyPhoto | null {
  if (typeof raw !== "string" || raw.length > 46000) return null;
  try {
    const { type, image, question, answer } = JSON.parse(raw);
    if (type !== "family-photo.show" || typeof image !== "string" || image.length > 42000 ||
      !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(image) ||
      typeof question !== "string" || question.length > 320 ||
      typeof answer !== "string" || answer.length > 240) return null;
    return { image, question, answer };
  } catch { return null; }
}
