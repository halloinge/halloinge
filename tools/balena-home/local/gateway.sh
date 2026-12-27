#!/bin/sh
set -eu
# Caddy restarts on a change of origin, dropping open connections to the old one.
host() { cat /run/enrol/host 2>/dev/null || echo pending; }
while :; do
  current=$(host)
  case "$current" in
    pending) config=Pending ;;
    omat-lokal.local) config=Local ;;
    *) config=Connect ;;
  esac
  export DEVICE_HOST="$current"
  caddy run --config "/etc/caddy/$config" --adapter caddyfile &
  child=$!
  trap 'kill "$child"; exit 0' TERM INT
  while [ "$(host)" = "$current" ]; do
    kill -0 "$child" || exit 1
    sleep 1
  done
  kill "$child" || true
  wait "$child" || true
done
