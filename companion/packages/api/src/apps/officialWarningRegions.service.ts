const OPEN_PLZ_ORIGIN = 'https://openplzapi.org';
const DISTRICT_KEY_PATTERN = /^\d{5}$/;

type OpenPlzLocality = {
  postalCode?: unknown;
  name?: unknown;
  district?: { key?: unknown; name?: unknown };
  federalState?: { name?: unknown };
};

export type OfficialWarningRegion = {
  districtKey: string;
  locationName: string;
  districtName: string;
  federalState: string;
  examplePostalCode: string | null;
};

function text(value: unknown, maximum: number): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, maximum) : '';
}

export function officialWarningRegionsFromLocalities(value: unknown): OfficialWarningRegion[] {
  if (!Array.isArray(value)) return [];
  const regions = new Map<string, OfficialWarningRegion>();

  for (const item of value as OpenPlzLocality[]) {
    const districtKey = text(item?.district?.key, 5);
    const districtName = text(item?.district?.name, 120);
    const federalState = text(item?.federalState?.name, 80);
    const locality = text(item?.name, 120);
    const postalCode = text(item?.postalCode, 5);
    if (!DISTRICT_KEY_PATTERN.test(districtKey) || !districtName || !federalState) continue;
    if (regions.has(districtKey)) continue;

    regions.set(districtKey, {
      districtKey,
      locationName: districtName,
      districtName,
      federalState,
      examplePostalCode: /^\d{5}$/.test(postalCode) ? postalCode : null,
    });

    // Prefer the familiar locality name for urban districts such as Leipzig or Berlin.
    if (locality && /Stadt/i.test(districtName)) {
      regions.set(districtKey, {
        ...regions.get(districtKey)!,
        locationName: locality,
      });
    }
  }

  return [...regions.values()].slice(0, 20);
}

export async function searchOfficialWarningRegions(query: unknown): Promise<OfficialWarningRegion[]> {
  const normalized = text(query, 80);
  if (normalized.length < 2) return [];

  const url = new URL('/de/Localities', OPEN_PLZ_ORIGIN);
  if (/^\d{5}$/.test(normalized)) url.searchParams.set('postalCode', normalized);
  else url.searchParams.set('name', normalized);
  url.searchParams.set('page', '1');
  url.searchParams.set('pageSize', '50');

  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'AvatarMediKi/1.0' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`OpenPLZ returned ${response.status}`);
  return officialWarningRegionsFromLocalities(await response.json());
}
