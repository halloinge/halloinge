import { DEFAULT_ENABLED_MAIN_MENU_APP_IDS, MAIN_MENU_APP_IDS, type MainMenuAppId } from './builtins.generated.js';
export { DEFAULT_ENABLED_MAIN_MENU_APP_IDS, MAIN_MENU_APP_IDS, type MainMenuAppId };

export const MAIN_MENU_ICON_STYLES = ['standard', 'familiar'] as const;
export type MainMenuIconStyle = (typeof MAIN_MENU_ICON_STYLES)[number];

export function configuredMainMenuIconStyle(value: unknown): MainMenuIconStyle {
  return value === 'familiar' ? 'familiar' : 'standard';
}

export type MainMenuItem = {
  appId: MainMenuAppId;
  enabled: boolean;
};

const MAIN_MENU_APP_ID_SET = new Set<string>(MAIN_MENU_APP_IDS);

export const DEFAULT_MAIN_MENU_ITEMS: MainMenuItem[] = [...DEFAULT_ENABLED_MAIN_MENU_APP_IDS, ...MAIN_MENU_APP_IDS.filter(appId => !DEFAULT_ENABLED_MAIN_MENU_APP_IDS.includes(appId))].map((appId) => ({
  appId,
  enabled: DEFAULT_ENABLED_MAIN_MENU_APP_IDS.includes(appId),
}));

export function configuredMainMenuItems(items: unknown): MainMenuItem[] {
  const configured: MainMenuItem[] = [];
  const seen = new Set<MainMenuAppId>();

  if (Array.isArray(items)) {
    items.forEach((item) => {
      const appId = item?.appId;
      if (typeof appId !== 'string' || !MAIN_MENU_APP_ID_SET.has(appId) || seen.has(appId as MainMenuAppId)) {
        return;
      }
      seen.add(appId as MainMenuAppId);
      configured.push({
        appId: appId as MainMenuAppId,
        enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
      });
    });
  }

  DEFAULT_MAIN_MENU_ITEMS.forEach((item) => {
    if (!seen.has(item.appId)) configured.push({ ...item, enabled: item.appId === "guide" && seen.size > 0 ? false : item.enabled });
  });

  return configured;
}
