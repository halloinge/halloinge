import { logger } from '@internetderdinge/api';
import type { OfficialWarningSeverity, OfficialWarningSettings } from '../apps/officialWarningSettings.js';

const NINA_API_ORIGIN = 'https://warnung.bund.de';
const CACHE_TTL_MS = 45_000;
const STALE_CACHE_TTL_MS = 10 * 60_000;
const MAX_WARNINGS = 12;
const SEVERITY_RANK: Record<OfficialWarningSeverity, number> = {
  Minor: 0,
  Moderate: 1,
  Severe: 2,
  Extreme: 3,
};

type NinaDashboardEntry = {
  id?: unknown;
  version?: unknown;
  startDate?: unknown;
  sent?: unknown;
  expiresDate?: unknown;
  expires?: unknown;
  severity?: unknown;
  type?: unknown;
  i18nTitle?: { de?: unknown };
  payload?: {
    type?: unknown;
    data?: {
      headline?: unknown;
      severity?: unknown;
      msgType?: unknown;
      valid?: unknown;
    };
  };
};

type NinaInfo = {
  language?: unknown;
  headline?: unknown;
  description?: unknown;
  instruction?: unknown;
  severity?: unknown;
  expires?: unknown;
  area?: Array<{ areaDesc?: unknown }>;
  parameter?: Array<{ valueName?: unknown; value?: unknown }>;
};

type NinaWarningDetail = {
  identifier?: unknown;
  sent?: unknown;
  msgType?: unknown;
  info?: NinaInfo[];
};

export type OfficialWarning = {
  id: string;
  headline: string;
  description: string;
  instruction: string;
  area: string;
  sender: string;
  sentAt: string;
  expiresAt: string | null;
  severity: OfficialWarningSeverity;
  messageType: 'Alert' | 'Update' | 'Cancel';
};

export type OfficialWarningsResult = {
  enabled: boolean;
  locationName: string | null;
  updatedAt: string;
  source: 'Bundeswarnportal / Warn-App NINA';
  warnings: OfficialWarning[];
};

type CacheEntry = {
  cachedAt: number;
  result: OfficialWarningsResult;
};

const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<OfficialWarningsResult>>();

function cleanText(value: unknown, maximum: number): string {
  if (typeof value !== 'string') return '';
  const withLines = value
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/p\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)));
  return withLines
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, maximum);
}

function isoDate(value: unknown): string | null {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function severity(value: unknown): OfficialWarningSeverity {
  return value === 'Extreme' || value === 'Severe' || value === 'Moderate' || value === 'Minor'
    ? value
    : 'Minor';
}

function messageType(value: unknown): OfficialWarning['messageType'] {
  const normalized = typeof value === 'string' ? value.toLowerCase() : '';
  if (normalized === 'cancel') return 'Cancel';
  if (normalized === 'update') return 'Update';
  return 'Alert';
}

function summarySeverity(summary: NinaDashboardEntry): OfficialWarningSeverity {
  return severity(summary.payload?.data?.severity || summary.severity);
}

function summarySentAt(summary: NinaDashboardEntry): string | null {
  return isoDate(summary.sent) || isoDate(summary.startDate);
}

function summaryExpiresAt(summary: NinaDashboardEntry): string | null {
  return isoDate(summary.expires) || isoDate(summary.expiresDate);
}

function summaryMessageType(summary: NinaDashboardEntry): OfficialWarning['messageType'] {
  return messageType(summary.payload?.data?.msgType || summary.type || summary.payload?.type);
}

function germanInfo(value: NinaWarningDetail): NinaInfo | null {
  const infos = Array.isArray(value.info) ? value.info : [];
  return (
    infos.find(({ language }) => typeof language === 'string' && language.toLowerCase() === 'de') ||
    infos.find(({ language }) => typeof language === 'string' && language.toLowerCase().startsWith('de-')) ||
    infos[0] ||
    null
  );
}

function senderFromInfo(info: NinaInfo | null): string {
  const parameters = Array.isArray(info?.parameter) ? info.parameter : [];
  const sender = parameters.find(({ valueName }) => valueName === 'sender_langname')?.value;
  return cleanText(sender, 180);
}

export function officialWarningFromNina(
  summaryValue: NinaDashboardEntry,
  detailValue?: NinaWarningDetail
): OfficialWarning | null {
  const id = cleanText(detailValue?.identifier, 240) || cleanText(summaryValue.id, 240);
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) return null;
  const info = detailValue ? germanInfo(detailValue) : null;
  const headline =
    cleanText(info?.headline, 500) ||
    cleanText(summaryValue.i18nTitle?.de, 500) ||
    cleanText(summaryValue.payload?.data?.headline, 500) ||
    'Amtliche Warnung';
  const sentAt = isoDate(detailValue?.sent) || summarySentAt(summaryValue);
  if (!sentAt) return null;
  const areas = (Array.isArray(info?.area) ? info.area : [])
    .map(({ areaDesc }) => cleanText(areaDesc, 180))
    .filter((area, index, values) => Boolean(area) && values.indexOf(area) === index);

  return {
    id,
    headline,
    description: cleanText(info?.description, 5000),
    instruction: cleanText(info?.instruction, 3000),
    area: areas.join(' · ').slice(0, 500),
    sender: senderFromInfo(info),
    sentAt,
    expiresAt: isoDate(info?.expires) || summaryExpiresAt(summaryValue),
    severity: severity(info?.severity || summarySeverity(summaryValue)),
    messageType: detailValue?.msgType ? messageType(detailValue.msgType) : summaryMessageType(summaryValue),
  };
}

function districtRegionCode(districtKey: string): string {
  if (!/^\d{5}$/.test(districtKey)) throw new Error('Invalid warning district key');
  return `${districtKey}0000000`;
}

async function fetchJson(url: URL): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'AvatarMediKi/1.0' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Bundeswarnportal returned ${response.status}`);
  return response.json();
}

function warningDetailUrl(identifier: string): URL {
  return new URL(`/api31/warnings/${encodeURIComponent(identifier)}.json`, NINA_API_ORIGIN);
}

function mergeDuplicateWarnings(values: OfficialWarning[]): OfficialWarning[] {
  const unique = new Map<string, OfficialWarning>();
  for (const warning of values) {
    const key = [
      warning.messageType,
      warning.severity,
      warning.headline.toLocaleLowerCase('de-DE'),
      warning.instruction.toLocaleLowerCase('de-DE'),
      warning.expiresAt || '',
    ].join('\u0000');
    const existing = unique.get(key);
    if (!existing) {
      unique.set(key, warning);
      continue;
    }
    if (warning.area && !existing.area.includes(warning.area)) {
      existing.area = [existing.area, warning.area].filter(Boolean).join(' · ').slice(0, 500);
    }
  }
  return [...unique.values()];
}

async function loadWarnings(settings: OfficialWarningSettings): Promise<OfficialWarningsResult> {
  const updatedAt = new Date().toISOString();
  if (!settings.enabled || !settings.districtKey || !settings.locationName) {
    return {
      enabled: false,
      locationName: settings.locationName,
      updatedAt,
      source: 'Bundeswarnportal / Warn-App NINA',
      warnings: [],
    };
  }

  const dashboardUrl = new URL(
    `/api31/dashboard/${districtRegionCode(settings.districtKey)}.json`,
    NINA_API_ORIGIN
  );
  const rawDashboard = await fetchJson(dashboardUrl);
  if (!Array.isArray(rawDashboard)) throw new Error('Bundeswarnportal returned an invalid dashboard');

  const threshold = SEVERITY_RANK[settings.minimumSeverity];
  const now = Date.now();
  const summaries = (rawDashboard as NinaDashboardEntry[])
    .filter((item) => {
      const expiresAt = summaryExpiresAt(item);
      return (
        item.payload?.data?.valid !== false &&
        SEVERITY_RANK[summarySeverity(item)] >= threshold &&
        (!expiresAt || Date.parse(expiresAt) > now)
      );
    })
    .sort((left, right) => {
      const severityDifference = SEVERITY_RANK[summarySeverity(right)] - SEVERITY_RANK[summarySeverity(left)];
      return severityDifference || String(summarySentAt(right) || '').localeCompare(String(summarySentAt(left) || ''));
    })
    .slice(0, MAX_WARNINGS);

  const warnings = await Promise.all(
    summaries.map(async (summary) => {
      const id = cleanText(summary.id, 240);
      if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) return null;
      try {
        return officialWarningFromNina(summary, (await fetchJson(warningDetailUrl(id))) as NinaWarningDetail);
      } catch {
        logger.error('Official warning detail request failed');
        return officialWarningFromNina(summary);
      }
    })
  );

  const mappedWarnings = warnings.filter((warning): warning is OfficialWarning => Boolean(warning));
  return {
    enabled: true,
    locationName: settings.locationName,
    updatedAt,
    source: 'Bundeswarnportal / Warn-App NINA',
    warnings: mergeDuplicateWarnings(mappedWarnings),
  };
}

export async function getOfficialWarnings(settings: OfficialWarningSettings): Promise<OfficialWarningsResult> {
  const key = `${settings.enabled}:${settings.districtKey || ''}:${settings.locationName || ''}:${settings.minimumSeverity}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) return cached.result;
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;

  const request = loadWarnings(settings)
    .then((result) => {
      cache.set(key, { cachedAt: Date.now(), result });
      return result;
    })
    .catch((error) => {
      if (cached && Date.now() - cached.cachedAt < STALE_CACHE_TTL_MS) return cached.result;
      throw error;
    })
    .finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
