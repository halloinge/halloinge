import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAIN_MENU_APP_IDS, DEFAULT_ENABLED_MAIN_MENU_APP_IDS, configuredMainMenuItems } from '../../src/apps/mainMenuApps.js';
import { updateAppsSchema } from '../../src/apps/apps.schemas.js';

describe('main menu catalog agreement', () => {
  it('keeps the device and companion editor catalogs aligned with API validation', () => {
    const root = new URL('../../../../../', import.meta.url);
    const generator = fileURLToPath(new URL('tools/sync-omat-apps.mjs', root));
    execFileSync(process.execPath, [generator, '--check']);
    const modules = readdirSync(new URL('deviceapp/src/apps/builtins/', root))
      .filter(name => name.endsWith('.tsx')).map(name => name.slice(0, -4));
    expect(modules.sort()).toEqual([...MAIN_MENU_APP_IDS].sort());
    expect(DEFAULT_ENABLED_MAIN_MENU_APP_IDS).toHaveLength(8);
    expect(configuredMainMenuItems(null).filter(item => item.enabled).map(item => item.appId))
      .toEqual(['weather', 'radio', 'music-making', 'photos', 'call', 'youtube', 'news', 'guide']);
  });

  it('accepts and preserves disabling every catalog app, including native apps', () => {
    const items = MAIN_MENU_APP_IDS.map(appId => ({ appId, enabled: false }));
    const result = updateAppsSchema.body.safeParse({
      organization: '507f1f77bcf86cd799439011', mainMenu: { items },
    });
    expect(result.success).toBe(true);
    if (result.success) expect(configuredMainMenuItems(result.data.mainMenu?.items)).toEqual(items);
  });
});
