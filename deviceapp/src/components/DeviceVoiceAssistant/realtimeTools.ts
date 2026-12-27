import { CALL_CONTACTS, type CallContact } from "../VideoCall/contacts";
import { RADIO_STATIONS } from "../DeviceControl";
import { navigationTarget } from "./assistantContext";
import {
  DEVICE_ASSISTANT_TOOL_NAMES,
  GLOBAL_VOLUME_MODES,
  NAVIGABLE_VIEW_IDS,
  RELATIVE_APP_ACTIONS,
  type DeviceAssistantToolCall,
  type DeviceAssistantToolName,
  type NavigableViewId,
  type StrictRealtimeFunctionTool,
} from "./types";

export const CALL_CONTACT_NAMES = Object.freeze(
  CALL_CONTACTS.map((contact) => contact.name),
);
export const RADIO_STATION_IDS = Object.freeze(
  RADIO_STATIONS.map((station) => station.id),
);

const EMPTY_PARAMETERS = {
  type: "object",
  properties: {},
  required: [],
  additionalProperties: false,
} as const;

/**
 * Strict schemas intentionally use enums for every device action target. The
 * runtime parser below still validates calls because model output is untrusted.
 */
export const DEVICE_ASSISTANT_REALTIME_TOOLS = [
  { type: "function", name: "get_device_status",
    description: "Liest geöffnete Ansicht, Radio, Spotify-Titel und Wiedergabezustand, Helligkeit und Geräteaktivität ohne Medikationsdaten.",
    parameters: EMPTY_PARAMETERS },
  { type: "function", name: "set_screen_brightness",
    description: "Stellt die native Bildschirmhelligkeit auf einen ausdrücklich gewünschten Prozentwert. Nur bei verfügbarer Hardware erfolgreich.",
    parameters: { type: "object", properties: { percent: { type: "number", minimum: 0, maximum: 100 } }, required: ["percent"], additionalProperties: false } },
  { type: "function", name: "control_spotify",
    description: "Pausiert oder setzt einen vorhandenen Spotify-Titel fort oder wechselt zum nächsten/vorherigen Titel. Wählt keine neue Playlist aus.",
    parameters: { type: "object", properties: { action: { type: "string", enum: ["resume", "pause", "next", "previous"] } }, required: ["action"], additionalProperties: false } },
  {
    type: "function",
    name: "navigate_to_view",
    description:
      "Öffnet ausschließlich eine freigegebene Geräteansicht. Bei 'Wetter zeigen/öffnen' weather verwenden; für eine reine Wetterfrage get_weather verwenden.",
    parameters: {
      type: "object",
      properties: {
        view: {
          type: "string",
          enum: NAVIGABLE_VIEW_IDS,
          description: "Die freigegebene Zielansicht.",
        },
      },
      required: ["view"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "go_back",
    description:
      "Geht innerhalb der Geräteoberfläche genau eine Ebene zurück. Nur bei einer eindeutigen Bitte wie 'zurück' verwenden.",
    parameters: EMPTY_PARAMETERS,
  },
  {
    type: "function",
    name: "control_current_app",
    description:
      "Steuert in der aktuell geöffneten App das nächste oder vorherige Element oder ausdrücklich die nächste beziehungsweise vorherige Seite.",
    parameters: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: RELATIVE_APP_ACTIONS,
          description:
            "next/previous für Elemente oder Schritte; next_page/previous_page nur bei einer ausdrücklich genannten Seite.",
        },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "get_current_context",
    description:
      "Liest die datensparsame aktuelle Geräteansicht, den sichtbaren App-Zustand mit Navigationsposition, Ortszeit und eine Zusammenfassung des heutigen Medikationsplans.",
    parameters: EMPTY_PARAMETERS,
  },
  {
    type: "function",
    name: "get_device_capabilities",
    description:
      "Listet die freigegebenen Gerätewerkzeuge, Radio-Sender und die aktuell möglichen App-Aktionen auf. Nutze dies bei Unsicherheit über verfügbare Funktionen.",
    parameters: EMPTY_PARAMETERS,
  },
  {
    type: "function",
    name: "get_medication_plan",
    description:
      "Liest ausschließlich den datensparsamen heutigen Medikationsplan. Nur bei einer passenden Nutzerfrage aufrufen.",
    parameters: EMPTY_PARAMETERS,
  },
  {
    type: "function",
    name: "get_weather",
    description:
      "Ruft aktuelle Wetterdaten ab. location ist null für den auf dem Gerät gespeicherten Standardort.",
    parameters: {
      type: "object",
      properties: {
        location: {
          type: ["string", "null"],
          description:
            "Gewünschter Ort oder null, wenn kein anderer Ort genannt wurde.",
        },
      },
      required: ["location"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "start_radio",
    description:
      "Startet genau einen freigegebenen Radiosender. Nur bei einer eindeutigen Nutzerbitte verwenden.",
    parameters: {
      type: "object",
      properties: {
        station_id: {
          type: "string",
          enum: RADIO_STATION_IDS,
          description: "Interne ID des eindeutig gewünschten Radiosenders.",
        },
      },
      required: ["station_id"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "stop_radio",
    description: "Stoppt das aktuell laufende Radio.",
    parameters: EMPTY_PARAMETERS,
  },
  {
    type: "function",
    name: "set_global_volume",
    description:
      "Ändert die gemeinsame Lautstärke (Systemlautstärke auf unterstützten Geräten, sonst App-Lautstärke). Bei mode set ist percent 0 bis 100; bei allen anderen Modi muss percent null sein. increase/decrease ändern um 10 Prozentpunkte.",
    parameters: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: GLOBAL_VOLUME_MODES,
          description: "set, increase, decrease, mute oder unmute.",
        },
        percent: {
          type: ["number", "null"],
          minimum: 0,
          maximum: 100,
          description: "Nur bei mode set eine Zahl von 0 bis 100, sonst null.",
        },
      },
      required: ["mode", "percent"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "get_audio_status",
    description:
      "Liest die aktuelle Lautstärke und den aktuellen Radiozustand.",
    parameters: EMPTY_PARAMETERS,
  },
  {
    type: "function",
    name: "start_call",
    description:
      "Startet nach einer eindeutigen Nutzerbitte einen Anruf bei genau einem freigegebenen Kontakt.",
    parameters: {
      type: "object",
      properties: {
        contact_name: {
          type: "string",
          enum: CALL_CONTACT_NAMES,
          description:
            "Eindeutiger, in der Companion-App eingerichteter Name des Kontakts.",
        },
      },
      required: ["contact_name"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "end_call",
    description:
      "Beendet oder lehnt den aktuellen Anruf nur nach einer eindeutigen Bitte wie 'Auflegen' oder 'Anruf beenden' ab.",
    parameters: EMPTY_PARAMETERS,
  },
] as const satisfies readonly StrictRealtimeFunctionTool[];

const DEFAULT_DEVICE_ASSISTANT_REALTIME_TOOLS: readonly StrictRealtimeFunctionTool[] =
  DEVICE_ASSISTANT_REALTIME_TOOLS;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(record: Record<string, unknown>, keys: readonly string[]) {
  const actualKeys = Object.keys(record);
  return (
    actualKeys.length === keys.length &&
    actualKeys.every((key) => keys.includes(key))
  );
}

function isToolName(value: string): value is DeviceAssistantToolName {
  return (DEVICE_ASSISTANT_TOOL_NAMES as readonly string[]).includes(value);
}

function isKnownNavigableViewId(value: unknown): value is NavigableViewId {
  return (
    typeof value === "string" &&
    (NAVIGABLE_VIEW_IDS as readonly string[]).includes(value)
  );
}

function isRelativeAppAction(
  value: unknown,
): value is (typeof RELATIVE_APP_ACTIONS)[number] {
  return (
    typeof value === "string" &&
    (RELATIVE_APP_ACTIONS as readonly string[]).includes(value)
  );
}

function isGlobalVolumeMode(
  value: unknown,
): value is (typeof GLOBAL_VOLUME_MODES)[number] {
  return (
    typeof value === "string" &&
    (GLOBAL_VOLUME_MODES as readonly string[]).includes(value)
  );
}

export class DeviceAssistantToolArgumentError extends Error {
  readonly code = "invalid_arguments" as const;

  constructor(message: string) {
    super(message);
    this.name = "DeviceAssistantToolArgumentError";
  }
}

function normalizedContactName(value: string) {
  return value
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("de-DE");
}

export function availableVoiceAssistantCallContacts(
  contacts: readonly CallContact[],
) {
  const byName = new Map<string, CallContact[]>();

  for (const contact of contacts) {
    const id = contact.id.trim();
    const name = contact.name.trim();
    const normalizedName = normalizedContactName(name);
    if (!id || !name || !normalizedName) continue;
    const existing = byName.get(normalizedName) || [];
    existing.push({ ...contact, id, name });
    byName.set(normalizedName, existing);
  }

  return [...byName.values()]
    .filter((matches) => matches.length === 1)
    .map(([contact]) => contact);
}

export function createDeviceAssistantRealtimeTools(
  contacts: readonly CallContact[],
  radioStations: readonly { id: string; name: string }[] = RADIO_STATIONS,
  navigableViews: readonly NavigableViewId[] = NAVIGABLE_VIEW_IDS,
): readonly StrictRealtimeFunctionTool[] {
  const callContacts = availableVoiceAssistantCallContacts(contacts);
  const contactNames = callContacts.map((contact) => contact.name);
  const radioStationIds = radioStations.map((station) => station.id);
  const navigableViewIds = [...new Set(navigableViews)].filter(
    isKnownNavigableViewId,
  );
  const navigableViewDescription = navigableViewIds
    .map((view) => `${view} = ${navigationTarget(view).label}`)
    .join(", ");

  return DEFAULT_DEVICE_ASSISTANT_REALTIME_TOOLS.flatMap((tool) => {
    if (tool.name === "navigate_to_view") {
      if (navigableViewIds.length === 0) return [];
      return [
        {
          type: "function" as const,
          name: "navigate_to_view" as const,
          description:
            "Öffnet ausschließlich eine aktuell verfügbare Geräteansicht. Bei 'Wetter zeigen/öffnen' weather verwenden; für eine reine Wetterfrage get_weather verwenden.",
          parameters: {
            type: "object" as const,
            properties: {
              view: {
                type: "string" as const,
                enum: navigableViewIds,
                description: `Die aktuell verfügbare Zielansicht: ${navigableViewDescription}.`,
              },
            },
            required: ["view"],
            additionalProperties: false,
          },
        } satisfies StrictRealtimeFunctionTool<"navigate_to_view">,
      ];
    }
    if (tool.name === "start_radio") {
      if (radioStationIds.length === 0) return [];
      return [
        {
          type: "function" as const,
          name: "start_radio" as const,
          description:
            "Startet genau einen aktuell in der Companion-App freigegebenen Radiosender. Nur bei einer eindeutigen Nutzerbitte verwenden.",
          parameters: {
            type: "object" as const,
            properties: {
              station_id: {
                type: "string" as const,
                enum: radioStationIds,
                description:
                  "Interne ID eines aktuell in der Companion-App freigegebenen Radiosenders.",
              },
            },
            required: ["station_id"],
            additionalProperties: false,
          },
        } satisfies StrictRealtimeFunctionTool<"start_radio">,
      ];
    }
    if (tool.name !== "start_call") return [tool];
    if (contactNames.length === 0) return [];

    return [
      {
        type: "function" as const,
        name: "start_call" as const,
        description:
          "Startet nach einer eindeutigen Nutzerbitte einen Anruf bei genau einem in der Companion-App eingerichteten Kontakt.",
        parameters: {
          type: "object" as const,
          properties: {
            contact_name: {
              type: "string",
              enum: contactNames,
              description:
                "Eindeutiger Name des anzurufenden Companion-Kontakts.",
            },
          },
          required: ["contact_name"],
          additionalProperties: false,
        },
      } satisfies StrictRealtimeFunctionTool<"start_call">,
    ];
  });
}

function parseArguments(rawArguments: string | unknown) {
  let parsed: unknown = rawArguments;

  if (typeof rawArguments === "string") {
    try {
      parsed = JSON.parse(rawArguments);
    } catch {
      throw new DeviceAssistantToolArgumentError(
        "Die Werkzeugargumente sind kein gültiges JSON-Objekt.",
      );
    }
  }

  if (!isRecord(parsed)) {
    throw new DeviceAssistantToolArgumentError(
      "Die Werkzeugargumente müssen ein Objekt sein.",
    );
  }

  return parsed;
}

export function parseDeviceAssistantToolCall(
  name: string,
  rawArguments: string | unknown,
  callContacts: readonly CallContact[] = CALL_CONTACTS,
  radioStationIds: readonly string[] = RADIO_STATION_IDS,
  navigableViews: readonly NavigableViewId[] = NAVIGABLE_VIEW_IDS,
): DeviceAssistantToolCall {
  if (!isToolName(name)) {
    throw new DeviceAssistantToolArgumentError(
      "Dieses Werkzeug ist nicht freigegeben.",
    );
  }

  const args = parseArguments(rawArguments);
  if (name === "get_device_status") {
    if (!hasOnlyKeys(args, [])) throw new DeviceAssistantToolArgumentError("Dieser Status erwartet keine Parameter.");
    return { name, arguments: {} };
  }
  if (name === "set_screen_brightness") {
    if (!hasOnlyKeys(args, ["percent"]) || typeof args.percent !== "number" || !Number.isFinite(args.percent) || args.percent < 0 || args.percent > 100) {
      throw new DeviceAssistantToolArgumentError("Die Helligkeit muss zwischen 0 und 100 Prozent liegen.");
    }
    return { name, arguments: { percent: Math.round(args.percent) } };
  }
  if (name === "control_spotify") {
    if (!hasOnlyKeys(args, ["action"]) || !["resume", "pause", "next", "previous"].includes(args.action as string)) {
      throw new DeviceAssistantToolArgumentError("Diese Spotify-Aktion ist nicht freigegeben.");
    }
    return { name, arguments: { action: args.action as "resume" | "pause" | "next" | "previous" } };
  }

  if (name === "navigate_to_view") {
    if (
      !hasOnlyKeys(args, ["view"]) ||
      !isKnownNavigableViewId(args.view) ||
      !navigableViews.includes(args.view)
    ) {
      throw new DeviceAssistantToolArgumentError(
        "Die Zielansicht ist nicht freigegeben.",
      );
    }
    // Resolve once as a second allowlist check before returning an action.
    navigationTarget(args.view);
    return { name, arguments: { view: args.view } };
  }

  if (name === "control_current_app") {
    if (!hasOnlyKeys(args, ["action"]) || !isRelativeAppAction(args.action)) {
      throw new DeviceAssistantToolArgumentError(
        "Die App-Aktion muss next, previous, next_page oder previous_page sein.",
      );
    }
    return { name, arguments: { action: args.action } };
  }

  if (
    name === "go_back" ||
    name === "get_current_context" ||
    name === "get_device_capabilities" ||
    name === "get_medication_plan" ||
    name === "stop_radio" ||
    name === "get_audio_status" ||
    name === "end_call"
  ) {
    if (!hasOnlyKeys(args, [])) {
      throw new DeviceAssistantToolArgumentError(
        "Dieses Werkzeug akzeptiert keine Argumente.",
      );
    }
    return { name, arguments: {} };
  }

  if (name === "get_weather") {
    if (!hasOnlyKeys(args, ["location"])) {
      throw new DeviceAssistantToolArgumentError(
        "Für die Wetterabfrage ist nur location erlaubt.",
      );
    }
    if (args.location !== null && typeof args.location !== "string") {
      throw new DeviceAssistantToolArgumentError(
        "Der Wetterort muss Text oder null sein.",
      );
    }
    const location =
      typeof args.location === "string"
        ? args.location
            .replace(/[\u0000-\u001f\u007f]/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 80) || null
        : null;
    return { name, arguments: { location } };
  }

  if (name === "start_radio") {
    if (
      !hasOnlyKeys(args, ["station_id"]) ||
      typeof args.station_id !== "string" ||
      !radioStationIds.includes(args.station_id)
    ) {
      throw new DeviceAssistantToolArgumentError(
        "Der Radiosender ist nicht freigegeben.",
      );
    }
    return { name, arguments: { station_id: args.station_id } };
  }

  if (name === "set_global_volume") {
    if (
      !hasOnlyKeys(args, ["mode", "percent"]) ||
      !isGlobalVolumeMode(args.mode)
    ) {
      throw new DeviceAssistantToolArgumentError(
        "Die Lautstärke-Aktion ist nicht gültig.",
      );
    }

    if (args.mode === "set") {
      if (
        typeof args.percent !== "number" ||
        !Number.isFinite(args.percent) ||
        args.percent < 0 ||
        args.percent > 100
      ) {
        throw new DeviceAssistantToolArgumentError(
          "Die Lautstärke muss zwischen 0 und 100 Prozent liegen.",
        );
      }
      return {
        name,
        arguments: { mode: args.mode, percent: Math.round(args.percent) },
      };
    }

    if (args.percent !== null) {
      throw new DeviceAssistantToolArgumentError(
        "Für diese Lautstärke-Aktion muss percent null sein.",
      );
    }
    return { name, arguments: { mode: args.mode, percent: null } };
  }

  if (name !== "start_call" || !hasOnlyKeys(args, ["contact_name"])) {
    throw new DeviceAssistantToolArgumentError(
      "Für einen Anruf ist nur contact_name erlaubt.",
    );
  }
  if (typeof args.contact_name !== "string") {
    throw new DeviceAssistantToolArgumentError(
      "Der Name des Anrufkontakts ist nicht gültig.",
    );
  }
  const contactName = normalizedContactName(args.contact_name);
  const contact = availableVoiceAssistantCallContacts(callContacts).find(
    (candidate) => normalizedContactName(candidate.name) === contactName,
  );
  if (!contact) {
    throw new DeviceAssistantToolArgumentError(
      "Der Kontakt ist nicht freigegeben oder nicht eindeutig.",
    );
  }
  return { name, arguments: { contact_id: contact.id } };
}
