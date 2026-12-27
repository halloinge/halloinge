#!/usr/bin/env bash
set -eu

cd /app

# Electron and the native keyboard must share the accessibility session bus.
# The system bus remains the existing, separate Balena host connection.
if [ "${BALENA_KIOSK:-0}" = "1" ] && [ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ]; then
  exec dbus-run-session -- "$0" "$@"
fi

export DBUS_SYSTEM_BUS_ADDRESS="${DBUS_SYSTEM_BUS_ADDRESS:-unix:path=/host/run/dbus/system_bus_socket}"
export PULSE_SERVER="${PULSE_SERVER:-unix:/run/pulse/native}"

if command -v bluetoothctl >/dev/null 2>&1 && ! timeout 3 bluetoothctl show >/dev/null 2>&1; then
  dbus-send \
    --system \
    --type=method_call \
    --dest=org.freedesktop.systemd1 \
    /org/freedesktop/systemd1 \
    org.freedesktop.systemd1.Manager.StartUnit \
    string:bluetooth.service \
    string:replace >/dev/null 2>&1 || true
fi

# Host D-Bus authenticates numeric UIDs against the host passwd database.
# Debian's container-only pulse UID is unknown to balenaOS; nobody (65534)
# exists on both. Keep the daemon unprivileged, with its audio device group.
pulse_owner=pulse:pulse
pulse_command=(pulseaudio --system)
if [ "${BALENA_KIOSK:-0}" = "1" ]; then
  pulse_owner=nobody:audio
  pulse_command=(runuser -u nobody -g audio -- env
    HOME=/data/pulse XDG_RUNTIME_DIR=/run/pulse
    PULSE_RUNTIME_PATH=/run/pulse PULSE_STATE_PATH=/data/pulse
    pulseaudio --system=no --disable-shm=yes)
fi
mkdir -p /run/pulse /data/pulse
# Migrate only the daemon's state, including files from older system-mode builds.
chown -hR "$pulse_owner" /run/pulse /data/pulse
chmod 700 /run/pulse /data/pulse
export PULSE_STATE_PATH=/data/pulse
# /run survives a restart of an existing container. An old daemon PID can then
# be reused by an unrelated process, causing PulseAudio to refuse startup.
# Remove only stale local endpoints; never disturb a running audio daemon.
pulse_pid=""
if [ -r /run/pulse/pid ]; then read -r pulse_pid < /run/pulse/pid || true; fi
if ! [[ "$pulse_pid" =~ ^[0-9]+$ ]] ||
   [ "$(cat "/proc/${pulse_pid:-0}/comm" 2>/dev/null || true)" != pulseaudio ]; then
  rm -f /run/pulse/pid /run/pulse/native
fi
# Load only our script: the default system.pa would claim the same socket first
# with cookie authentication, preventing the root-owned Electron bridge access.
if ! pactl info >/dev/null 2>&1 &&
   ! "${pulse_command[@]}" --daemonize=yes --disallow-exit --exit-idle-time=-1 -n --file=/app/pulse-system.pa; then
  unset PULSE_SERVER
fi

# Apply model-specific microphone routing after UCM has initialized the card.
# Missing hardware must not prevent the app or its recovery controls starting.
node /app/balena/audio-routing.cjs || true

if [ "${BALENA_KIOSK:-0}" != "1" ]; then
  exec /opt/electron/electron --no-sandbox .
fi

# Read Linux hardware keys independently of the focused Electron view. The
# helper holds a temporary host logind inhibitor; no host config is rewritten.
python3 -u /app/balena/hardware-buttons.py &
buttons_pid=$!
node /app/remoteDesktop.cjs &
remote_desktop_pid=$!
# Accessibility is shared by Electron and its managed native keyboard.
export NO_AT_BRIDGE=0
export ACCESSIBILITY_ENABLED=1
# Keep the VNC password out of Electron and its renderer processes.
unset KIOSK_REMOTE_PASSWORD
/opt/electron/electron --no-sandbox . &
electron_pid=$!
cleanup() {
  kill "$buttons_pid" "$remote_desktop_pid" "$electron_pid" 2>/dev/null || true
  wait "$buttons_pid" "$remote_desktop_pid" "$electron_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
status=0
wait "$electron_pid" || status=$?
exit "$status"
