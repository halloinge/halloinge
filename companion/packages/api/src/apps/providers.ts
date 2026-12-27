export const MAX_PROVIDERS = 24;
export const DEFAULT_PROVIDER_COLOR = '#238D68';

export type ProviderSettings = {
  id: string;
  name: string;
  category: string;
  color: string;
  phoneNumber: string;
  phoneType: 'landline' | 'mobile';
  openingHours: string;
  address?: string;
  notes?: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const E164_PATTERN = /^\+[1-9]\d{7,14}$/;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export function configuredProviders(value: unknown): ProviderSettings[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  return value.slice(0, MAX_PROVIDERS).flatMap((candidate): ProviderSettings[] => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const entry = candidate as Record<string, unknown>;
    const id = text(entry.id, 36).toLowerCase();
    const name = text(entry.name, 160);
    const category = text(entry.category, 120);
    const rawColor = text(entry.color, 7);
    const color = COLOR_PATTERN.test(rawColor) ? rawColor.toUpperCase() : DEFAULT_PROVIDER_COLOR;
    const phoneNumber = text(entry.phoneNumber, 16);
    const openingHours = text(entry.openingHours, 1000);
    if (
      !UUID_PATTERN.test(id) ||
      seen.has(id) ||
      !name ||
      !category ||
      !E164_PATTERN.test(phoneNumber) ||
      !openingHours
    ) {
      return [];
    }
    seen.add(id);

    const address = text(entry.address, 240);
    const notes = text(entry.notes, 500);
    return [
      {
        id,
        name,
        category,
        color,
        phoneNumber,
        phoneType: entry.phoneType === 'mobile' ? 'mobile' : 'landline',
        openingHours,
        ...(address ? { address } : {}),
        ...(notes ? { notes } : {}),
      },
    ];
  });
}
