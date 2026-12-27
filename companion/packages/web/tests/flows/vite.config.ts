import { defineConfig, mergeConfig } from "vite";
import appConfig from "../../vite.config";

// This entry point serves isolated UI fixtures only. It cannot build an app.
export default defineConfig(async (env) => {
  if (env.command !== "serve" || env.mode !== "playwright")
    throw new Error("Tests only");
  const config =
    typeof appConfig === "function" ? await appConfig(env) : appConfig;
  return mergeConfig(config, {
    cacheDir: "node_modules/.vite-flows",
  });
});
