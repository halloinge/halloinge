export const OFFICIAL_WARNING_SEVERITIES = ['Minor', 'Moderate', 'Severe', 'Extreme'] as const;

export type OfficialWarningSeverity = (typeof OFFICIAL_WARNING_SEVERITIES)[number];

export type OfficialWarningSettings = {
  enabled: boolean;
  districtKey: string | null;
  locationName: string | null;
  minimumSeverity: OfficialWarningSeverity;
};

export const DEFAULT_OFFICIAL_WARNING_SETTINGS: OfficialWarningSettings = {
  enabled: false,
  districtKey: null,
  locationName: null,
  minimumSeverity: 'Minor',
};

export function configuredOfficialWarnings(value: unknown): OfficialWarningSettings {
  const candidate = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const districtKey =
    typeof candidate.districtKey === 'string' && /^\d{5}$/.test(candidate.districtKey.trim())
      ? candidate.districtKey.trim()
      : null;
  const locationName =
    typeof candidate.locationName === 'string' && candidate.locationName.trim()
      ? candidate.locationName.trim().slice(0, 120)
      : null;
  const minimumSeverity = OFFICIAL_WARNING_SEVERITIES.includes(
    candidate.minimumSeverity as OfficialWarningSeverity
  )
    ? (candidate.minimumSeverity as OfficialWarningSeverity)
    : DEFAULT_OFFICIAL_WARNING_SETTINGS.minimumSeverity;

  return {
    enabled: candidate.enabled === true && Boolean(districtKey && locationName),
    districtKey,
    locationName,
    minimumSeverity,
  };
}
