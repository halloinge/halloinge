#!/usr/bin/env bash
# Build self-contained USB media from a verified unbooted Dell factory payload.
# The resulting image is a standalone OS and includes no disk flasher.
set -euo pipefail
cd "$(dirname "$0")/../../.."
dir="$PWD/tools/balena-home/image"
source_image="$PWD/output/latitude-onboarding/omat-latitude-7320-installer.img"
destination=${1:?Usage: bash tools/balena-home/image/build.sh NEW_OUTPUT_DIRECTORY [DEVICE_PROFILE_DIRECTORY]}
test "$#" -le 2
mode=(--local)
extras=()
if [[ ${2:-} == --universal ]]; then
  mode=(--universal)
  extras=(connect)
elif [[ $# == 2 ]]; then
  profile=$(cd "$2" && pwd -P)
  host=$(basename "$profile")
  test -f "$profile/token" && test ! -L "$profile/token"
  grep -Eq '^[0-9a-f]{64}$' "$profile/token"
  test "$(wc -c < "$profile/token")" -eq 65
  mode=(--connect --host "$host")
  extras=(connect)
fi
test -f "$source_image" && test ! -L "$source_image"
test "$(shasum -a 256 "$source_image" | cut -c1-64)" = 0c4958318f2cefae712548e1d050e59df7821cfefa00dec6831ec5956e491de2
mkdir -m 700 "$destination"
destination=$(cd "$destination" && pwd)
if [[ ${mode[0]} == --connect && "$destination/" == "$PWD/"* ]]; then
  echo "Keep personalized images outside the repository." >&2
  exit 1
fi
work=$(mktemp -d)
work=$(cd "$work" && pwd -P)
echo "Temporary workspace: $work"
project="$work/project"
node tools/balena-home/prepare.mjs "${mode[@]}" --output "$project"
docker compose -p omat7320 -f "$project/docker-compose.yml" config -q
docker build -t omat-local-imgtools:7320 "$dir"
# Use the host architecture for the static web build. Runtime is always amd64.
sed 's/^FROM node:/FROM --platform=$BUILDPLATFORM node:/' "$project/companion/packages/web/Dockerfile" > "$work/Web.dell"
docker build --platform linux/amd64 --build-arg COMPANION_SELF_HOST_ORIGIN=same-origin \
  --build-arg NGINX_CONFIG=nginx.home.conf -t omat7320-companion -f "$work/Web.dell" "$project/companion"
DOCKER_DEFAULT_PLATFORM=linux/amd64 docker compose -p omat7320 -f "$project/docker-compose.yml" build mongo web gateway ${extras[@]+"${extras[@]}"}
if [[ -n ${OMAT_CACHED_API:-} && ${mode[0]} != --universal ]]; then
  docker build --platform linux/amd64 --network=none --build-arg "RUNTIME=$OMAT_CACHED_API" \
    -t omat7320-companion-api -f "$dir/Api.cached" "$project/companion"
else
  docker build --platform linux/amd64 -t omat7320-companion-api -f "$project/companion/packages/api/Dockerfile" "$project/companion"
fi
# The helper sees only the build scripts, the scratch directory and, during
# extraction, the read-only original. No Docker socket or block device mounts.
helper=(docker run --rm --privileged --network none -v "$dir:/scripts:ro")
"${helper[@]}" -v "$work:/work" -v "$source_image:/src/dell.img:ro" omat-local-imgtools:7320 bash /scripts/base.sh
node "$dir/target.mjs" "$project" "$work"
docker save omat7320-web omat7320-companion omat7320-mongo | \
  "${helper[@]}" -i -v "$work:/work" omat-local-imgtools:7320 bash /scripts/load.sh load
docker save omat7320-gateway omat7320-companion-api | \
  "${helper[@]}" -i -v "$work:/work" omat-local-imgtools:7320 bash /scripts/load.sh load
if [[ ${mode[0]} == --connect || ${mode[0]} == --universal ]]; then
  docker save omat7320-connect | \
    "${helper[@]}" -i -v "$work:/work" omat-local-imgtools:7320 bash /scripts/load.sh load
fi
if [[ ${mode[0]} == --connect ]]; then
  # Never place the credential in the build context, compose or an image layer.
  "${helper[@]}" -v "$work:/work" -v "$profile/token:/provision/token:ro" omat-local-imgtools:7320 bash /scripts/load.sh finalize
else
  "${helper[@]}" -v "$work:/work" omat-local-imgtools:7320 bash /scripts/load.sh finalize
fi
"${helper[@]}" -v "$work:/work:ro" omat-local-imgtools:7320 bash /scripts/verify.sh
"${helper[@]}" -v "$work:/work:ro" omat-local-imgtools:7320 bash /scripts/fsck.sh
bash "$dir/pack.sh" "$work" "$destination"
node -e "require('node:fs').rmSync(process.argv[1], {recursive:true,force:true})" "$work"
