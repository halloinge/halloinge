#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
here="$PWD"
cd ../../companion/packages/web
# Use the Companion app workspace's React, scanner, UI and Vite configuration.
# No workspace .env files, third-party scripts or account APIs on the public host.
COMPANION_SELF_HOST_ORIGIN=same-origin node --input-type=module - "$here" <<'JS'
import { readFile } from "node:fs/promises";
import { build } from "vite";
const here = process.argv[2];
const html = await readFile(here + "/index.html", "utf8");
await build({
  envDir: false,
  publicDir: false,
  plugins: [{
    name: "companion-connect",
    transformIndexHtml: { order: "pre", handler: () => html },
  }],
  build: { outDir: here + "/dist", emptyOutDir: true },
});
JS
cp public/icon-192.png public/tabler-icons-LICENSE.txt "$here/dist/"
