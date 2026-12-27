#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
here="$PWD"

# Run Vite from each workspace so its own plugins, aliases and React version apply.
build_catalog() (
  cd "$here/../../$1"
  export COMPANION_SELF_HOST_ORIGIN=same-origin
  node --input-type=module - "$here" "$2" "$3" <<'JS'
import { readFile } from "node:fs/promises";
import { build } from "vite";

const [, , here, catalog, title] = process.argv;
const html = await readFile(here + "/index.html", "utf8");
await build({
  publicDir: false,
  // Neither catalog needs application credentials or deployment settings.
  envDir: here,
  plugins: [{
    name: "standalone-design-system",
    transformIndexHtml: {
      order: "pre",
      handler: () => html.replace("%CATALOG_TITLE%", title),
    },
  }],
  build: { outDir: here + "/dist/" + catalog, emptyOutDir: true },
});
JS
  cp public/icon-192.png public/tabler-icons-LICENSE.txt "$here/dist/$2/"
)

build_catalog deviceapp device "Device App"
mkdir -p dist/device/photos
cp ../../deviceapp/public/photos/{bergsee,blumengarten,waldweg}.jpg dist/device/photos/
build_catalog companion/packages/web companion "Companion App"
