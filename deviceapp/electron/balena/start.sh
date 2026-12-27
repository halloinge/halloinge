#!/usr/bin/env bash
# Adapted from smarthomeagentur/avatar-base balenaStart.sh, d03181faa9fc.
# See UPSTREAM.md for provenance and deliberately omitted host mutations.
set -euo pipefail

export DBUS_SYSTEM_BUS_ADDRESS="${DBUS_SYSTEM_BUS_ADDRESS:-unix:path=/host/run/dbus/system_bus_socket}"
export DISPLAY="${DISPLAY:-:0}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/avatarmediki-electron-runtime}"
mkdir -p "$XDG_RUNTIME_DIR" /tmp/.X11-unix
chmod 700 "$XDG_RUNTIME_DIR"
chmod 1777 /tmp /tmp/.X11-unix

# Network setup must not delay the kiosk or offline Wi-Fi recovery.
# Both daemons stay on the host; this helper only uses their D-Bus APIs.
python3 /app/balena/cellular.py &

# Optional matching SOF bundle is provisioned once in persistent device storage.
# A missing or incompatible bundle must never prevent the offline Wi-Fi UI.
node /app/balena/audio-modules.cjs || true

camera_ready=0
if [ -f /data/hardware/camera/manifest.json ] && node /app/balena/camera-modules.cjs; then
  camera_ready=1
fi

# Let Chromium shared memory grow on demand up to 20% of physical RAM.
# This is a ceiling, not a reservation, and scales across device sizes.
if ! mount -o remount,size=20% /dev/shm; then
  echo "[kiosk] Shared-memory resize unavailable; using the existing mount."
fi

if [ "${UDEV:-1}" = "1" ]; then
  /lib/systemd/systemd-udevd --daemon || true
  udevadm trigger --action=add || true
  udevadm settle --timeout=10 || true
fi

# Optional USB NFC reader. Reader failure must not block kiosk startup.
pcscd --foreground &

# The host owns drivers and NetworkManager. Provide already-present camera,
# microphone and speaker nodes without starting a second NetworkManager.
for subsystem in /sys/class/video4linux /sys/bus/media/devices /sys/class/sound; do
  for device in "$subsystem"/*; do
    [ -r "$device/dev" ] || continue
    name=$(basename "$device")
    target="/dev/$name"
    if [ "$subsystem" = /sys/class/sound ]; then
      mkdir -p /dev/snd
      target="/dev/snd/$name"
    fi
    IFS=: read -r major minor < "$device/dev"
    if [ ! -e "$target" ]; then mknod "$target" c "$major" "$minor" || true; fi
    chgrp audio "$target" 2>/dev/null || true
    chmod 660 "$target" 2>/dev/null || true
  done
done

if [ "$camera_ready" = 1 ]; then
  # PSYS has no V4L2 class entry. Read its devnum from the auxiliary device.
  for device in /sys/bus/auxiliary/devices/intel_ipu6.psys.*/ipu-psys0; do
    if [ -r "$device/dev" ] && [ ! -e /dev/ipu-psys0 ]; then
      IFS=: read -r major minor < "$device/dev"
      mknod /dev/ipu-psys0 c "$major" "$minor"
    fi
  done
  # libcamera's software ISP uses the host udmabuf allocator on this kernel.
  if [ -r /sys/class/misc/udmabuf/dev ] && [ ! -e /dev/udmabuf ]; then
    IFS=: read -r major minor < /sys/class/misc/udmabuf/dev
    mknod /dev/udmabuf c "$major" "$minor"
  fi
  node /app/balena/camera-service.cjs &
fi

# Clean only a stale lock belonging to this display, never another X server.
display_number=${DISPLAY#:}
display_number=${display_number%%.*}
if [[ ! "$display_number" =~ ^[0-9]+$ ]]; then
  echo "[kiosk] DISPLAY must name a local X display (for example :0)." >&2
  exit 1
fi
lock="/tmp/.X${display_number}-lock"
if [ -f "$lock" ]; then
  read -r x_pid < "$lock" || true
  if [[ "${x_pid:-}" =~ ^[0-9]+$ ]] && kill -0 "$x_pid" 2>/dev/null; then
    echo "[kiosk] Display already in use: $DISPLAY" >&2
    exit 1
  fi
  rm -f "$lock" "/tmp/.X11-unix/X${display_number}"
fi

# Generic modesetting supports ARM64 Raspberry Pi and amd64 tablets without
# the previous architecture-specific external X-server image.
exec startx /app/start-electron.sh -- /usr/bin/Xorg "$DISPLAY" -s 0 -dpms -nocursor -nolisten tcp
