import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { intakeTemplatePlugin } from "../../intakeTemplatePlugin";

// Run from companion/ with:
// yarn workspace @avatarmediki/companion-web vitest run --config tests/unit/vitest.config.ts
export default defineConfig({
  plugins: [intakeTemplatePlugin()],
  css: {
    preprocessorOptions: { scss: { api: "modern-compiler" } },
  },
  resolve: {
    alias: {
      ui: fileURLToPath(new URL("../../src/ui", import.meta.url)),
      helpers: fileURLToPath(new URL("../../src/helpers", import.meta.url)),
      ducks: fileURLToPath(new URL("../../src/ducks", import.meta.url)),
      components: fileURLToPath(
        new URL("../../src/components", import.meta.url)
      ),
    },
  },
  test: {
    environment: "node",
    include: [
      "tests/unit/**/*.test.ts",
      "tests/unit/**/*.test.tsx",
      "src/components/CompanionSync/settingsInvalidation.test.ts",
      "src/components/SettingsApps/components/CalendarSettings/*.test.ts",
      "src/components/SettingsApps/SettingsStructure.test.tsx",
      "src/components/SettingsApps/components/DeviceDiagnostics/RemoteWifi.test.tsx",
      "src/components/SettingsApps/components/DeviceDiagnostics/deviceDiagnostics.test.ts",
      "src/components/SettingsApps/components/DevicesSettings/DevicesSettings.test.tsx",
    ],
    environmentMatchGlobs: [
      ["**/SettingsStructure.test.tsx", "jsdom"],
      ["**/RemoteWifi.test.tsx", "jsdom"],
      ["**/DevicesSettings.test.tsx", "jsdom"],
    ],
  },
});
