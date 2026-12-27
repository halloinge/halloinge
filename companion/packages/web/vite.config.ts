import { captionModel } from "./captionModel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { checkReleaseEnvironment, selfHostedTarget } from "./releaseEnvironment";
import react from "@vitejs/plugin-react-swc";
import tsconfigPaths from "vite-tsconfig-paths";
import viteCommonjs from "vite-plugin-commonjs";
import svgr from "vite-plugin-svgr";
import path from "path";
import { intakeTemplatePlugin } from "./intakeTemplatePlugin";

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const sameOrigin = command === "build" && process.env.COMPANION_SELF_HOST_ORIGIN === "same-origin";
  if (command === "build") {
    const origin = process.env.COMPANION_SELF_HOST_ORIGIN;
    if (origin && !sameOrigin) Object.assign(process.env, selfHostedTarget(origin));
    if (process.env.NODE_ENV === "development") throw new Error("Release builds require production mode");
    if (!origin) checkReleaseEnvironment(loadEnv(mode, __dirname, "REACT_APP_"));
  }
  return {
    // Only the prebuilt self-hosted web image follows the browser origin.
    // Native and hosted releases retain the checked-in release target.
    define: sameOrigin ? {
      "import.meta.env.REACT_APP_SERVER_BASE_URL": JSON.stringify("same-origin"),
      "import.meta.env.REACT_APP_AUTH_REDIRECT_URL": "globalThis.location.origin",
      "import.meta.env.REACT_APP_SERVER_WEBSITE_URL": "globalThis.location.origin",
    } : undefined,
    plugins: [
      tailwindcss(),
      react(),
      intakeTemplatePlugin(),
      captionModel(),
      tsconfigPaths(),
      svgr(),
      viteCommonjs({
        advanced: {
          importRules: "namedFirst",
        },
      }),
    ],
    resolve: {
      alias: {
        scss: path.resolve(__dirname, "src/scss"),
      },
      dedupe: ["react", "react-dom"],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Cache the React runtime independently of app and translation updates.
            if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react-runtime";
            if (id.includes("/node_modules/@zxing/")) return "barcode-reader";
            if (/\/node_modules\/(i18next|i18next-browser-languagedetector|react-i18next)\//.test(id)) return "i18n";
            if (id.includes("/node_modules/@sentry/")) return "sentry";
          },
        },
      },
    },
    preview: {
      port: 9200,
    },
    // for dev
    server: {
      port: 9200,
    },
    css: {
      preprocessorOptions: {
        scss: {
          api: "modern-compiler",
          quietDeps: true,
          silenceDeprecations: ["import"],
        },
      },
    },
    // Expose public application settings only.
    envPrefix: [
      "REACT_APP_AUTH_REDIRECT_URL",
      "REACT_APP_IDENTIFIER",
      "REACT_APP_NAME",
      "REACT_APP_SERVER_BASE_URL",
      "REACT_APP_SERVER_WEBSITE_URL",
      "REACT_APP_VERSION",
      "REACT_APP_WEBRTC_ICE_SERVERS",
      "REACT_APP_SENTRY_DSN",
      "REACT_APP_SENTRY_ENABLED",
      "REACT_APP_SENTRY_RELEASE",
      "REACT_APP_SENTRY_ENVIRONMENT",
    ],
    esbuild: command === "build" ? { drop: ["console", "debugger"] } : undefined,
  };
});
