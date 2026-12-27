#!/usr/bin/env bash
# Build a disposable stack without privileged containers or published host ports.
set -euo pipefail
cd "$(dirname "$0")/../.."
test_file=tools/balena-home/smoke.mjs
case ${1:-classic} in
  phone|direct) test_file=tools/balena-home/local/check.mjs; export LOCAL_FLOW=$1; set -- --local ;;
  classic) set -- ;;
  *) exit 2 ;;
esac
work=$(mktemp -d)
project="omat-check-$(node -p "require('node:crypto').randomUUID()")"
compose() {
  docker compose -p "$project" -f "$work/home/isolate.yml" "$@"
}
cleanup() {
  if [[ -f "$work/home/isolate.yml" ]]; then
    compose down -v --remove-orphans --rmi local
  fi
  node -e "require('node:fs').rmSync(process.argv[1], {recursive: true, force: true})" "$work"
}
trap cleanup EXIT
if [[ ${LOCAL_FLOW:-} == phone ]]; then
  node - "$work/reader.js" <<'JS'
require('./deviceapp/node_modules/esbuild').buildSync({
  entryPoints: [require.resolve('@zxing/library', { paths: ['./companion/packages/web'] })],
  bundle: true, globalName: 'ZXing', minify: true, outfile: process.argv[2],
});
JS
fi
node tools/balena-home/prepare.mjs --host omat.example.invalid --output "$work/home" "$@"
docker compose -p "$project" -f "$work/home/docker-compose.yml" config -q
node --input-type=module - "$work/home" <<'JS'
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const yaml = createRequire(import.meta.url)('./deviceapp/node_modules/js-yaml');
const dir = process.argv[2];
const config = yaml.load(fs.readFileSync(dir + '/docker-compose.yml', 'utf8'));
const { services } = config;
assert.equal(services['next-pwa'].environment.KIOSK_URL, 'http://127.0.0.1:3000/home-start');
assert.equal(services.gateway.network_mode, 'host');
delete services['next-pwa'];
delete services.gateway.network_mode;
delete config.version;
for (const service of Object.values(services)) {
  assert.ok(!service.privileged && !service.ports && !service.network_mode);
}
fs.writeFileSync(dir + '/isolate.yml', yaml.dump(config));
JS
compose up --build -d
run_check() {
  local container ca restart=$1
  shift
  if [[ -f "$work/reader.js" ]]; then set -- -v "$work/reader.js:/tmp/reader.js:ro"; fi
  container=$(compose ps -q gateway)
  for attempt in {1..30}; do
    if ca=$(compose exec -T gateway cat /data/caddy/pki/authorities/local/root.crt 2>/dev/null); then break; fi
    sleep 1
  done
  docker run --rm -i "$@" --network "container:$container" -e LOCAL_FLOW -e TEST_CA="$ca" -e AFTER_RESTART="$restart" \
    --entrypoint node "$(compose images -q companion-api)" --input-type=module < "$test_file"
}
run_check no
compose restart
run_check yes
