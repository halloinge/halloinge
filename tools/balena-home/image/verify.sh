#!/bin/bash
source /scripts/parts.sh
sgdisk -v "$image"
part "$image" resin-boot /bootnew
test -s /bootnew/EFI/BOOT/bootx64.efi || test -s /bootnew/EFI/BOOT/BOOTX64.EFI
test -z "$(ls -A /bootnew/system-connections)"
jq -e '.hostname=="omat-lokal" and .deviceType=="generic-amd64" and .developmentMode==false and
  (.apiKey==null and .apiEndpoint==null and .applicationId==null and .uuid==null and .installer==null)' /bootnew/config.json >/dev/null
grub-editenv /bootnew/EFI/BOOT/grub_extraenv list
grep -iE 'VERSION=|PRETTY_NAME=' /bootnew/os-release | head -3
part "$image" resin-rootA /rootfs
test -n "$(find /rootfs/balena/overlay2 -path '*/diff/usr/lib/modules/6.18.48-yocto-standard' -type d -print -quit)"
part "$image" resin-data /data
test -s /data/docker/image/overlay2/repositories.json
test -d /data/docker/volumes/7320_settings/_data/hardware/intel-camera
test -d /data/docker/volumes/extra-firmware/_data/intel
test "$(find /data/docker/volumes/7320_settings/_data/electron -type f | wc -l)" = 1
find /data/docker/overlay2 -path '*/diff/app/preload.cjs' -exec grep -HE 'wifi:scan|wifi:connect|keyboard:' {} \; | cut -c88-200 | head -7
find /data/docker/overlay2 -path '*/diff/app/main.cjs' -exec grep -HE 'KIOSK_URL|keyboardPreload|onscreen-keyboard|systemKeyboard' {} \; | cut -c88-200 | head -10
if [[ -f /data/apps.json ]]; then
  cmp /work/apps.json /data/apps.json
  jq -e '(.apps | length)==1 and (.apps[].releases[].services |
    length==(if has("connect") then 7 else 6 end))' /data/apps.json >/dev/null
  credential=/data/docker/volumes/7320_connect-key/_data/token
  if jq -e '.apps[].name=="inge-universal"' /data/apps.json >/dev/null; then
    test ! -e /data/docker/volumes/7320_connect-key/_data
    test ! -e /data/docker/volumes/7320_identity/_data
    jq -e '.apps[].releases[].services.connect.environment=={"OMAT_UNIVERSAL":"1"}' /data/apps.json >/dev/null
  elif jq -e '.apps[].releases[].services.connect' /data/apps.json >/dev/null; then
    test "$(stat -c %a "$credential")" = 600
    grep -Eq '^[a-f0-9]{64}$' "$credential"
    if grep -Fqf "$credential" /data/apps.json; then exit 1; fi
  else
    test ! -e "$credential"
  fi
  jq -e '.apps[].releases[].services |
    [.["next-pwa"], .["companion-api"]] |
    all(.composition.healthcheck | .startPeriod=="300s" and .start_period==null and .timeout=="15s")' \
    /data/apps.json >/dev/null
  jq -er '.apps[].releases[].services["next-pwa"].composition.command |
    select(.[0:2]==["/bin/bash", "-ec"]) | .[2] |
    select(contains("timeout 3 bluetoothctl show") and endswith("exec /app/balena/start.sh"))' \
    /data/apps.json | bash -n
  while read -r ref; do
    id=$(jq -er --arg ref "$ref" '[.Repositories[] | .[$ref] // empty][0]' /data/docker/image/overlay2/repositories.json)
    jq -er --arg ref "$ref" 'select(.architecture=="amd64") | $ref+"  "+.architecture' "/data/docker/image/overlay2/imagedb/content/sha256/${id#sha256:}"
  done < <(jq -r '.apps[].releases[].services[].image' /data/apps.json)
elif [[ ${1:-} != probe ]]; then
  exit 1
fi
echo 'Verified boot configuration, kernel and clean hardware payload'
df -h /data
