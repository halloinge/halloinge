import type { NavigableViewId } from "@/components/DeviceVoiceAssistant";
import {
  DEFAULT_ENABLED_MAIN_MENU_APP_IDS, MAIN_MENU_APP_IDS, BUILTIN_VOICE_VIEWS, type MainMenuAppId,
} from "../../apps/builtins.generated";

export { DEFAULT_ENABLED_MAIN_MENU_APP_IDS, MAIN_MENU_APP_IDS, type MainMenuAppId };
export { MAIN_MENU_APP_LABELS } from "../../apps/builtins.generated";
export const MAIN_MENU_APP_VOICE_VIEWS = BUILTIN_VOICE_VIEWS satisfies Record<MainMenuAppId, NavigableViewId>;

export type MainMenuIconStyle = "standard" | "familiar";

export function configuredMainMenuIconStyle(value: unknown): MainMenuIconStyle {
  return value === "familiar" ? "familiar" : "standard";
}

export type MainMenuItem = {
  appId: MainMenuAppId;
  enabled: boolean;
};

const MAIN_MENU_APP_ID_SET = new Set<string>(MAIN_MENU_APP_IDS);

export const DEFAULT_MAIN_MENU_ITEMS: MainMenuItem[] = [...DEFAULT_ENABLED_MAIN_MENU_APP_IDS, ...MAIN_MENU_APP_IDS.filter(appId => !DEFAULT_ENABLED_MAIN_MENU_APP_IDS.includes(appId))].map(
  (appId) => ({ appId, enabled: DEFAULT_ENABLED_MAIN_MENU_APP_IDS.includes(appId) }),
);

export function configuredMainMenuItems(items: unknown): MainMenuItem[] {
  const configured: MainMenuItem[] = [];
  const seen = new Set<MainMenuAppId>();

  if (Array.isArray(items)) {
    items.forEach((item) => {
      const appId = item?.appId;
      if (
        typeof appId !== "string" ||
        !MAIN_MENU_APP_ID_SET.has(appId) ||
        seen.has(appId as MainMenuAppId)
      ) {
        return;
      }
      seen.add(appId as MainMenuAppId);
      configured.push({
        appId: appId as MainMenuAppId,
        enabled: typeof item.enabled === "boolean" ? item.enabled : true,
      });
    });
  }

  DEFAULT_MAIN_MENU_ITEMS.forEach((item) => {
    if (!seen.has(item.appId)) configured.push({ ...item, enabled: item.appId === "guide" && seen.size > 0 ? false : item.enabled });
  });
  return configured;
}

/** Apply native availability after the saved visibility and order. */
export function enabledMainMenuItems(
  items: unknown,
  capabilities: { homeAssistant?: boolean; whatsapp?: boolean } = {},
): MainMenuItem[] {
  return configuredMainMenuItems(items).filter(
    (item) => item.enabled && (item.appId !== "whatsapp" || capabilities.whatsapp),
  );
}
