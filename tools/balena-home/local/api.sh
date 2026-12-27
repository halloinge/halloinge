#!/bin/sh
# Restart the API with a new Better Auth origin only on a deliberate mode change.
while :; do
  node --loader ts-node/esm --experimental-specifier-resolution=node home-start.mjs &
  child=$!
  trap 'kill "$child"; exit 0' TERM INT
  wait "$child"
  status=$?
  [ "$status" = 75 ] || exit "$status"
done
