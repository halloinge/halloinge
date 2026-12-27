/* global AbortSignal */
// Shared by the hosted server and the optional local Electron bridge.
class HomeAssistantError extends Error {
  constructor(message, status = 500, code) { super(message); this.status = status; this.code = code; }
}

const HOME_ASSISTANT_ACTIONS = [
    "turn_on",
    "turn_off",
    "activate",
    "open",
    "close",
    "acknowledge",
];
const ENTITY_ID_PATTERN = /^(light|scene|cover|sensor|binary_sensor|alert)\.[a-z0-9_]+$/;
const MAX_ENTITIES = 32;
const REQUEST_TIMEOUT_MS = 8_000;
const ACTION_SERVICE = {
    turn_on: { domain: "light", service: "turn_on" },
    turn_off: { domain: "light", service: "turn_off" },
    activate: { domain: "scene", service: "turn_on" },
    open: { domain: "cover", service: "open_cover" },
    close: { domain: "cover", service: "close_cover" },
    acknowledge: { domain: "alert", service: "turn_off" },
};
function isRecord(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function safeText(value, maximumLength) {
    if (typeof value !== "string")
        return "";
    return value
        // Strip control characters from device-supplied display text.
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maximumLength);
}
function titleFromEntityId(entityId) {
    const objectId = entityId.split(".", 2)[1] || entityId;
    return objectId
        .split("_")
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
}
function normalizeHomeAssistantEntityIds(values) {
    const normalized = [];
    const seen = new Set();
    for (const value of values) {
        const entityId = safeText(value, 255).toLowerCase();
        if (!ENTITY_ID_PATTERN.test(entityId) ||
            seen.has(entityId) ||
            normalized.length >= MAX_ENTITIES) {
            continue;
        }
        seen.add(entityId);
        normalized.push(entityId);
    }
    return normalized;
}
function apiBaseUrl(value) {
    try {
        const url = new URL(value);
        if (url.protocol !== "http:" && url.protocol !== "https:")
            return null;
        if (url.username || url.password)
            return null;
        url.search = "";
        url.hash = "";
        url.pathname = url.pathname.replace(/\/+$/, "");
        return url;
    }
    catch {
        return null;
    }
}
function entityDomain(entityId) {
    return entityId.split(".", 1)[0];
}
function binarySensorLabel(state, deviceClass) {
    const active = state === "on";
    if (["door", "garage_door", "opening", "window"].includes(deviceClass)) {
        return active ? "Offen" : "Geschlossen";
    }
    if (deviceClass === "motion" || deviceClass === "occupancy") {
        return active ? "Bewegung erkannt" : "Keine Bewegung";
    }
    if (["moisture", "smoke", "gas", "safety"].includes(deviceClass)) {
        return active ? "Warnung" : "In Ordnung";
    }
    return active ? "Aktiv" : "Inaktiv";
}
function statePresentation(domain, state, attributes) {
    if (state === "unavailable" || state === "unknown" || !state) {
        return { stateLabel: "Nicht verfügbar", detail: null };
    }
    if (domain === "light") {
        const brightness = Number(attributes.brightness);
        const detail = state === "on" && Number.isFinite(brightness)
            ? `${Math.round((Math.max(0, Math.min(255, brightness)) / 255) * 100)} % Helligkeit`
            : null;
        return { stateLabel: state === "on" ? "An" : "Aus", detail };
    }
    if (domain === "scene") {
        return { stateLabel: "Bereit", detail: null };
    }
    if (domain === "cover") {
        const labels = {
            open: "Offen",
            closed: "Geschlossen",
            opening: "Wird geöffnet",
            closing: "Wird geschlossen",
        };
        const position = Number(attributes.current_position);
        return {
            stateLabel: labels[state] || safeText(state, 80),
            detail: Number.isFinite(position)
                ? `${Math.max(0, Math.min(100, Math.round(position)))} % geöffnet`
                : null,
        };
    }
    if (domain === "binary_sensor") {
        return {
            stateLabel: binarySensorLabel(state, safeText(attributes.device_class, 40)),
            detail: null,
        };
    }
    if (domain === "alert") {
        if (state === "on") {
            return {
                stateLabel: "Warnung aktiv",
                detail: "Bitte prüfen Sie die Situation.",
            };
        }
        if (state === "off") {
            return {
                stateLabel: "Bestätigt – weiterhin aktiv",
                detail: "Die Warnung wurde bestätigt, das Problem besteht aber noch.",
            };
        }
        if (state === "idle") {
            return { stateLabel: "In Ordnung", detail: null };
        }
    }
    const unit = safeText(attributes.unit_of_measurement, 24);
    return {
        stateLabel: `${safeText(state, 80)}${unit ? ` ${unit}` : ""}`,
        detail: null,
    };
}
function entityActions(domain, state) {
    if (state === "unavailable" || state === "unknown" || !state)
        return [];
    if (domain === "light")
        return [state === "on" ? "turn_off" : "turn_on"];
    if (domain === "scene")
        return ["activate"];
    if (domain === "cover") {
        if (state === "closed")
            return ["open"];
        if (state === "open")
            return ["close"];
    }
    if (domain === "alert" && state === "on")
        return ["acknowledge"];
    return [];
}
function projectEntity(entityId, value) {
    const domain = entityDomain(entityId);
    const state = safeText(value?.state, 80).toLowerCase() || "unavailable";
    const attributes = isRecord(value?.attributes) ? value.attributes : {};
    const presentation = statePresentation(domain, state, attributes);
    return {
        id: entityId,
        domain,
        name: safeText(attributes.friendly_name, 120) || titleFromEntityId(entityId),
        state,
        stateLabel: presentation.stateLabel,
        detail: presentation.detail,
        available: state !== "unavailable" && state !== "unknown",
        actions: entityActions(domain, state),
    };
}
function createHomeAssistantClient(rawConfig, request = fetch, HttpError = HomeAssistantError) {
    const url = apiBaseUrl(rawConfig.apiUrl);
    const accessToken = rawConfig.accessToken.trim();
    const entityIds = normalizeHomeAssistantEntityIds(rawConfig.entityIds);
    const configured = Boolean(url && accessToken && entityIds.length > 0);
    const allowedEntityIds = new Set(entityIds);
    const requestJson = async (path, init) => {
        if (!configured || !url) {
            throw new HttpError("Home Assistant ist noch nicht vollständig konfiguriert.", 503, "HomeAssistantNotConfigured");
        }
        const target = new URL(url);
        const pathPrefix = url.pathname.replace(/\/+$/, "");
        target.pathname = `${pathPrefix}/api/${path}`;
        try {
            const response = await request(target, {
                ...init,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                redirect: "error",
                headers: {
                    accept: "application/json",
                    authorization: `Bearer ${accessToken}`,
                    ...(init?.body ? { "content-type": "application/json" } : {}),
                    ...init?.headers,
                },
            });
            if (!response.ok) {
                const message = response.status === 401 || response.status === 403
                    ? "Home Assistant hat die Anmeldung abgelehnt."
                    : "Home Assistant hat die Anfrage nicht angenommen.";
                throw new HttpError(message, 502, "HomeAssistantUpstreamError");
            }
            return (await response.json());
        }
        catch (error) {
            if (error instanceof HttpError)
                throw error;
            throw new HttpError("Home Assistant ist derzeit nicht erreichbar.", 502, "HomeAssistantUnavailable");
        }
    };
    return {
        configured,
        entityIds,
        async snapshot() {
            if (!configured) {
                return {
                    configured: false,
                    connected: false,
                    entities: [],
                    updatedAt: null,
                };
            }
            const value = await requestJson("states");
            if (!Array.isArray(value)) {
                throw new HttpError("Home Assistant hat einen ungültigen Status geliefert.", 502, "HomeAssistantInvalidResponse");
            }
            const states = new Map();
            for (const candidate of value) {
                if (!isRecord(candidate))
                    continue;
                const entityId = safeText(candidate.entity_id, 255).toLowerCase();
                if (allowedEntityIds.has(entityId)) {
                    states.set(entityId, candidate);
                }
            }
            return {
                configured: true,
                connected: true,
                entities: entityIds.map((entityId) => projectEntity(entityId, states.get(entityId))),
                updatedAt: new Date().toISOString(),
            };
        },
        async execute(entityIdValue, action) {
            const entityId = safeText(entityIdValue, 255).toLowerCase();
            if (!allowedEntityIds.has(entityId)) {
                throw new HttpError("Dieses Home-Assistant-Gerät ist nicht freigegeben.", 403, "HomeAssistantEntityNotAllowed");
            }
            const service = ACTION_SERVICE[action];
            if (!service || entityDomain(entityId) !== service.domain) {
                throw new HttpError("Diese Aktion ist für das gewählte Gerät nicht erlaubt.", 400, "HomeAssistantActionNotAllowed");
            }
            await requestJson(`services/${service.domain}/${service.service}`, {
                method: "POST",
                body: JSON.stringify({ entity_id: entityId }),
            });
            return { ok: true, entityId, action };
        },
    };
}

module.exports = { HOME_ASSISTANT_ACTIONS, normalizeHomeAssistantEntityIds, createHomeAssistantClient };
