import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

// The three Docker builds intentionally have separate contexts. Check in
// deterministic TS projections so each remains independently buildable.
const at = path => new URL("../" + path, import.meta.url);
const { apps, defaultMenu, packageIcons } = JSON.parse(await readFile(at("apps/builtins.json"), "utf8"));
const ids = apps.map(app => app.id);
assert.equal(new Set(ids).size, ids.length, "Duplicate built-in app ID");
assert.equal(new Set(defaultMenu).size, defaultMenu.length);
assert(defaultMenu.every(id => ids.includes(id)));
for (const app of apps) {
  assert(/^[a-z][a-z-]+$/.test(app.id) && app.name && app.voice && app.settings);
  assert(["builtin", "system"].includes(app.kind));
}
const map = key => Object.fromEntries(apps.map(app => [app.id, app[key]]));
const json = value => JSON.stringify(value, null, 2);
const header = "// Generated from apps/builtins.json by node tools/sync-omat-apps.mjs.\n";
const shared = header +
  'export const MAIN_MENU_APP_IDS = ' + json(ids) + ' as const;\n' +
  'export type MainMenuAppId = (typeof MAIN_MENU_APP_IDS)[number];\n' +
  'export const DEFAULT_ENABLED_MAIN_MENU_APP_IDS: readonly MainMenuAppId[] = ' + JSON.stringify(defaultMenu) + ';\n';
const labels = 'export const MAIN_MENU_APP_LABELS = ' + json(map("name")) + ' as const;\n' +
  'export const PACKAGE_ICONS = ' + json(packageIcons) + ' as const;\n' +
  'export function packageIconId(id: string) {\n' +
  '  return Object.prototype.hasOwnProperty.call(PACKAGE_ICONS, id) ? PACKAGE_ICONS[id as keyof typeof PACKAGE_ICONS] : null;\n' +
  '}\n';
for (const [file, text] of [
  ["companion/packages/api/src/apps/builtins.generated.ts", shared],
  ["deviceapp/src/apps/builtins.generated.ts", shared + labels + 'export const BUILTIN_VOICE_VIEWS = ' + json(map("voice")) + ' as const;\n'],
  ["companion/packages/web/src/components/SettingsApps/builtins.generated.ts", shared + labels + 'export const BUILTIN_SETTINGS = ' + json(map("settings")) + ' as const;\n'],
]) {
  if (process.argv.includes("--check")) {
    assert.equal(await readFile(at(file), "utf8"), text, file + " is stale. Run node tools/sync-omat-apps.mjs");
  } else {
    await writeFile(at(file), text);
  }
}
