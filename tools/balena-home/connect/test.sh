#!/usr/bin/env bash
# Full ACME and browser integration, confined to a disposable Docker network.
set -euo pipefail
cd "$(dirname "$0")/../../.."
dir="$PWD/tools/balena-home/connect"
base=$(mktemp -d)
base=$(cd "$base" && pwd -P)
project="omat-lab-$(node -p "require('node:crypto').randomUUID()")"
pebble=ghcr.io/letsencrypt/pebble@sha256:0c81f05db371f436c97fb894bd6d2ab8fc9c8e2ce40f8bef8a8e15941bcd75ef
compose_lab() { docker compose -p "$project" -f "$base/lab.yml" "$@"; }
cleanup() {
  set +e
  if [[ -f "$base/lab.yml" ]]; then
    compose_lab down -v --remove-orphans --rmi local
  fi
  docker image rm "$project-test" >/dev/null 2>&1
  if [[ -n ${source_id:-} ]]; then docker rm "$source_id" >/dev/null; fi
  node -e "require('node:fs').rmSync(process.argv[1], {recursive:true,force:true})" "$base"
}
trap cleanup EXIT
if [[ ${OMAT_TEST_WEB:-} == 1 ]]; then
  [[ ${OMAT_TEST_UNIVERSAL:-} == 1 && ${OMAT_TEST_OFFLINE:-} != 1 ]]
  bash tools/companion-web/build.sh
fi
if [[ ${OMAT_TEST_UNIVERSAL:-} == 1 ]]; then
  # Reserve a deterministic DNS alias in this disposable network only.
  mkdir -p "$base/keys/registrations" "$base/keys/device"
  host=$(node --input-type=module - "$base/keys/device" <<'JS'
import { randomBytes, createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const hash = value => createHash('sha256').update(value).digest('hex');
const key = randomBytes(32).toString('hex');
const domain = process.env.OMAT_TEST_WEB === '1' ? 'connect.halloinge.com' : 'connect.omat.test';
writeFileSync(process.argv[2] + '/' + hash(domain), key, {mode:0o600});
console.log(hash('device:' + key).slice(0,24) + '.' + domain);
JS
)
  node tools/balena-home/prepare.mjs --universal --output "$base/stack"
  touch "$base/root.pem"
else
  host=$(node "$dir/provision.mjs" connect.omat.test "$base/keys")
  node tools/balena-home/prepare.mjs --connect --host "$host" --output "$base/stack"
  if grep -RFqf "$base/keys/$host/token" "$base/stack"; then exit 1; fi
fi
echo "$host" > "$base/host"
source_id=$(docker create --network none "$pebble")
docker cp "$source_id:/test/config/pebble-config.json" "$base/pebble-config.json"
docker cp "$source_id:/test/certs/pebble.minica.pem" "$base/authority.pem"
node "$dir/lab.mjs" "$base" "$pebble"
compose_lab config -q
compose_lab build
docker build --build-arg "API=$project-companion-api" -f "$dir/Dockerfile.test" -t "$project-test" "$dir"
# Validate the unmodified public configuration without contacting an issuer.
docker run --rm --network none -v "$base/stack/gateway/Caddyfile:/etc/caddy/Caddyfile:ro" \
  caddy:2.11.9-alpine caddy validate --config /etc/caddy/Caddyfile
docker run --rm --network none -e OMAT_CONNECT_DOMAIN=connect.omat.test \
  -v "$dir/Issuer.Caddyfile:/etc/caddy/Caddyfile:ro" caddy:2.11.9-alpine caddy validate --config /etc/caddy/Caddyfile
compose_lab up -d --no-build pebble relay
for i in {1..20}; do
  if compose_lab exec -T relay python -c "import ssl,urllib.request;print(urllib.request.urlopen('https://pebble:15000/roots/0', context=ssl.create_default_context(cafile='/lab.pem'), timeout=8).read().decode())" > "$base/root.pem"; then break; fi
  sleep 1
done
test -s "$base/root.pem"
if [[ ${OMAT_TEST_WEB:-} == 1 ]]; then compose_lab up -d --no-build portal; fi
compose_lab up -d --no-build connect
probe_lab() { compose_lab exec -T connect python - "$1" < "$dir/probe.py"; }
browser() {
  local id
  id=$(compose_lab ps -q gateway)
  docker run --rm -i --network "container:$id" -v "$base/reader.js:/tmp/reader.js:ro" \
    -v "$base/root.pem:/tmp/root.pem:ro" -e LOCAL_FLOW=phone -e TEST_CONNECT_HOST="$host" \
    -e AFTER_RESTART="$1" -e TEST_INVITE="${invite:-}" "$project-test" < "$dir/../local/check.mjs"
}
if [[ ${OMAT_TEST_UNIVERSAL:-} == 1 ]]; then
  if [[ ${OMAT_TEST_OFFLINE:-} == 1 ]]; then
    docker run --rm -i --network "container:$(compose_lab ps -q gateway)" \
      -v "$base/root.pem:/tmp/root.pem:ro" -e LOCAL_FLOW=direct -e TEST_OFFLINE=1 \
      "$project-test" < "$dir/../local/check.mjs"
    compose_lab exec -T connect python -c "from pathlib import Path; root=Path('/var/lib/omat-connect'); assert (root/'selection').read_text()=='local' and not (root/'previous').exists() and not Path('/run/connect/ready').exists()"
    echo 'PASS Direct setup without Wi-Fi, relay, invitation or phone'
    exit 0
  fi
  compose_lab up -d --no-build issuer
  invite=$(compose_lab exec -T relay python enrollment.py invite)
  browser no
  compose_lab restart relay companion-api connect
  probe_lab ready
  browser yes
  compose_lab exec -T relay python enrollment.py revoke "${host%%.*}"
  probe_lab revoked
  echo 'PASS Universal activation, restart and revocation'
  exit 0
fi
probe_lab offline
compose_lab up -d --no-build issuer
probe_lab ready
browser no
compose_lab restart relay companion-api
probe_lab ready
browser yes
mv "$base/keys/registrations/${host%%.*}" "$base/revoked"
probe_lab revoked
mv "$base/revoked" "$base/keys/registrations/${host%%.*}"
probe_lab ready
echo 'PASS Omat Connect with two independently issued TLS certificates'
