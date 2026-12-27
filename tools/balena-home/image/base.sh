#!/bin/bash
source /scripts/parts.sh
# This verified factory image contains the unbooted Dell kiosk, supervisor,
# matching audio and camera payloads. Never copy the outer automatic flasher.
test ! -e "$image"
part /src/dell.img flash-rootA /outer
base=/outer/opt/balena-image-generic-amd64.balenaos-img
part "$base" resin-boot /oldboot
part "$base" resin-data /olddata
part "$base" resin-state /state
hardware=(/olddata/docker/volumes/[0-9]*_settings/_data/hardware)
test "${#hardware[@]}" = 1
test -d "${hardware[0]}"
jq -e '.deviceType=="generic-amd64" and .deviceId==null and .uuid==null' /oldboot/config.json >/dev/null
jq -er '.apps[].releases[].services["next-pwa"].image' /olddata/apps.json > /work/kiosk.ref
test "$(wc -l < /work/kiosk.ref)" = 1
# Preserve the bootloader and OS partition GUIDs. Rebuild the FAT partition
# from an allowlist, including its free space, to exclude fleet credentials.
first=$(sfdisk --json "$base" | jq -er '.partitiontable.partitions[4] | select(.name=="resin-data") | .start')
test "$first" = 4227072
dd if="$base" of="$image" bs=4M count=1 conv=sparse status=none
dd if="$base" of="$image" bs=4M skip=11 seek=11 count=$((first/8192-11)) conv=sparse,notrunc status=none
truncate -s 10G "$image"
sgdisk -e "$image" >/dev/null
sgdisk -d 5 -n "5:$first:0" -c 5:resin-data -t 5:8300 "$image" >/dev/null
part "$image" resin-boot - rw
mkfs.vfat -n resin-boot "$loop"
mount_part /bootnew rw
for name in EFI balena-image balena-keys balenaos.fingerprint device-type.json image-version-info os-release splash; do
  cp -r "/oldboot/$name" /bootnew/
done
mkdir /bootnew/system-connections /bootnew/system-proxy
cat > /bootnew/config.json <<'JSON'
{"deviceType":"generic-amd64","country":"DE","hostname":"omat-lokal","developmentMode":false,"localMode":false,"os":{"kernel":{"extraFirmwareVol":"extra-firmware"}}}
JSON
part "$image" resin-data - rw
mkfs.ext4 -q -F -m 0 -L resin-data -U "$(blkid -s UUID -o value "$(findmnt -no SOURCE /olddata)")" "$loop"
mount_part /data rw
cd /olddata
cp -a remove_me_to_reset resin-data /data/
mkdir -p /data/docker/volumes/7320_settings/_data
cp -a docker/{image,overlay2} /data/docker/
cp -a docker/volumes/extra-firmware /data/docker/volumes/
cp -a "${hardware[0]}" /data/docker/volumes/7320_settings/_data/
mkdir /data/docker/volumes/7320_settings/_data/electron
printf '%s\n' '{"selectedAddress":null,"internalSink":"alsa_output.pci-0000_00_1f.3-platform-sof_sdw.HiFi__hw_sofsoundwire_2__sink"}' > /data/docker/volumes/7320_settings/_data/electron/audio-output.json
cd /
sync
df -h /data
du -sh "$image"
ls -A /state
