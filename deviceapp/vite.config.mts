import { captionModel } from "./captionModel.mts";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backendTarget =
  process.env.VITE_BACKEND_URL || "http://127.0.0.1:3204";
// Identifies the actual loaded bundle, even if deployment happened before its
// first update check. All replicas must use the same built artifact.
const buildId = randomUUID();

export default defineConfig({
  define: { __APP_BUILD_ID__: JSON.stringify(buildId) },
  plugins: [tailwindcss(), react(), captionModel(), {
    name: "local-reader-model",
    apply: "build",
    generateBundle() {
      // The OCR worker derives this exact filename from the language code.
      this.emitFile({
        type: "asset",
        fileName: "ocr/deu.traineddata.gz",
        source: readFileSync(new URL("./node_modules/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz", import.meta.url)),
      });
    },
  }, {
    name: "device-app-version",
    apply: "build",
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { name: "app-build-id", content: buildId } }];
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "app-version.json",
        source: JSON.stringify({ buildId }),
      });
    },
  }],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
    // Match the previous webpack `resolve.symlinks = false` behavior.
    preserveSymlinks: true,
  },
  css: {
    preprocessorOptions: {
      scss: {
        silenceDeprecations: ["legacy-js-api"],
      },
    },
  },
  build: {
    outDir: "dist",
    target: "es2017",
  },
  server: {
    port: 3203,
    proxy: {
      "/api": backendTarget,
      "/auth": backendTarget,
      "/runtime-config.js": backendTarget,
      "/realtime": {
        target: backendTarget,
        ws: true,
      },
      "/calls": {
        target: backendTarget,
        ws: true,
      },
    },
  },
});
