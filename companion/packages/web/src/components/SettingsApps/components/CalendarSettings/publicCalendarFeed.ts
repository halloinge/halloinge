export const PUBLIC_CALENDAR_URL_MAX_LENGTH = 2048;
export const PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH = 64;

export type PublicCalendarFeed = {
  url: string;
  filterKey?: string;
};

export type PublicCalendarFeedResult =
  | { value: PublicCalendarFeed; error: null }
  | { value: null; error: string };

const PUBLIC_CALENDAR_STATUSES = new Set<string>([
  "disabled",
  "ok",
  "stale",
  "error",
]);
const PUBLIC_CALENDAR_ERROR_CODES = new Set<string>([
  "FETCH_FAILED",
  "INVALID_FEED",
]);

export type PublicCalendarFeedStatus = {
  configured: boolean;
  revision: string | null;
  host: string | null;
  filterKey: string | null;
  status: "disabled" | "ok" | "stale" | "error";
  eventCount: number;
  lastSyncedAt: string | null;
  errorCode?: "FETCH_FAILED" | "INVALID_FEED";
};

export function normalizePublicCalendarFeed(
  urlValue: string,
  filterKeyValue: string
): PublicCalendarFeedResult {
  const url = urlValue.trim();
  const filterKey = filterKeyValue.trim();

  if (!url) {
    return {
      value: null,
      error: "Bitte geben Sie einen öffentlichen ICS-Link ein.",
    };
  }

  if (url.length > PUBLIC_CALENDAR_URL_MAX_LENGTH) {
    return {
      value: null,
      error: `Der Kalender-Link darf höchstens ${PUBLIC_CALENDAR_URL_MAX_LENGTH} Zeichen lang sein.`,
    };
  }
  const normalizedFilterKey = normalizePublicCalendarFilterKey(filterKey);
  if (normalizedFilterKey.error) {
    return {
      value: null,
      error: normalizedFilterKey.error,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return {
      value: null,
      error: "Bitte geben Sie einen vollständigen, gültigen Kalender-Link ein.",
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      value: null,
      error: "Der Kalender-Link muss HTTPS verwenden.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      value: null,
      error:
        "Kalender-Links mit Benutzername oder Passwort werden nicht unterstützt.",
    };
  }

  if (parsed.port && parsed.port !== "443") {
    return {
      value: null,
      error: "Der Kalender-Link darf nur den HTTPS-Standardport 443 verwenden.",
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const isIpv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
  const isIpv6 = hostname.includes(":") || hostname.startsWith("[");
  if (isIpv4 || isIpv6) {
    return {
      value: null,
      error:
        "Der Kalender-Link muss einen Hostnamen statt einer IP-Adresse verwenden.",
    };
  }

  return {
    value: {
      url,
      ...(normalizedFilterKey.value
        ? { filterKey: normalizedFilterKey.value }
        : {}),
    },
    error: null,
  };
}

export function normalizePublicCalendarFilterKey(filterKeyValue: string): {
  value: string | null;
  error: string | null;
} {
  const filterKey = filterKeyValue.trim();
  if (!filterKey) return { value: null, error: null };
  if (filterKey.length > PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH) {
    return {
      value: null,
      error: `Der Filter-Key darf höchstens ${PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH} Zeichen lang sein.`,
    };
  }
  if (!/^[a-z\d][a-z\d._-]*$/i.test(filterKey)) {
    return {
      value: null,
      error:
        "Der Filter-Key darf nur Buchstaben, Zahlen, Punkt, Bindestrich und Unterstrich enthalten.",
    };
  }
  return { value: filterKey, error: null };
}

export function publicCalendarFeedStatus(
  value: unknown
): PublicCalendarFeedStatus | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.configured !== "boolean" ||
    typeof candidate.status !== "string" ||
    !PUBLIC_CALENDAR_STATUSES.has(candidate.status)
  ) {
    return null;
  }

  const revisionIsNull = candidate.revision === null;
  const revision =
    typeof candidate.revision === "string" &&
    /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(
      candidate.revision
    )
      ? candidate.revision
      : null;
  if ((!revision && !revisionIsNull) || (candidate.configured && !revision)) {
    return null;
  }

  const safeHost =
    typeof candidate.host === "string" &&
    /^[a-z\d.-]{1,253}$/i.test(candidate.host)
      ? candidate.host
      : null;
  const safeFilterKey =
    typeof candidate.filterKey === "string" &&
    candidate.filterKey.length <= PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH &&
    /^[a-z\d][a-z\d._-]*$/i.test(candidate.filterKey)
      ? candidate.filterKey
      : null;
  const eventCount =
    typeof candidate.eventCount === "number" &&
    Number.isSafeInteger(candidate.eventCount) &&
    candidate.eventCount >= 0
      ? candidate.eventCount
      : 0;
  const lastSyncedAt =
    typeof candidate.lastSyncedAt === "string" &&
    !Number.isNaN(new Date(candidate.lastSyncedAt).getTime())
      ? candidate.lastSyncedAt
      : null;
  const errorCode =
    typeof candidate.errorCode === "string" &&
    PUBLIC_CALENDAR_ERROR_CODES.has(candidate.errorCode)
      ? (candidate.errorCode as PublicCalendarFeedStatus["errorCode"])
      : undefined;

  return {
    configured: candidate.configured,
    revision,
    host: safeHost,
    filterKey: safeFilterKey,
    status: candidate.status as PublicCalendarFeedStatus["status"],
    eventCount,
    lastSyncedAt,
    ...(errorCode ? { errorCode } : {}),
  };
}

export function publicCalendarRevisionConflict(
  loadedRevision: string | null,
  currentStatus: PublicCalendarFeedStatus | null,
  draftIsDirty: boolean
): boolean {
  return Boolean(
    draftIsDirty && currentStatus && loadedRevision !== currentStatus.revision
  );
}
