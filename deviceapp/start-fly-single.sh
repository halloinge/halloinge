#!/usr/bin/env bash
set -euo pipefail

export PYTHONUNBUFFERED=1
YOLO_PORT="${YOLO_PORT:-8000}"
YOLO_PID=""
WEB_PID=""

PORT="$YOLO_PORT" python3 -u /app/yolo/yolo_server.py \
  > >(sed -u 's/^/[YOLO] /') \
  2> >(sed -u 's/^/[YOLO][ERR] /' >&2) &
YOLO_PID=$!

READY=0
for _ in $(seq 1 180); do
  if (echo > "/dev/tcp/127.0.0.1/$YOLO_PORT") >/dev/null 2>&1; then
    READY=1
    break
  fi
  if ! kill -0 "$YOLO_PID" >/dev/null 2>&1; then
    echo "YOLO process exited during startup"
    break
  fi
  sleep 1
done

if [ "$READY" -ne 1 ]; then
  echo "YOLO did not become ready on port $YOLO_PORT"
  exit 1
fi

cleanup() {
  trap - EXIT INT TERM
  if [ -n "$WEB_PID" ]; then
    kill "$WEB_PID" 2>/dev/null || true
  fi
  if [ -n "$YOLO_PID" ]; then
    kill "$YOLO_PID" 2>/dev/null || true
  fi
  if [ -n "$WEB_PID" ]; then
    wait "$WEB_PID" 2>/dev/null || true
  fi
  if [ -n "$YOLO_PID" ]; then
    wait "$YOLO_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

cd /app/web
node server-dist/server/index.js &
WEB_PID=$!

set +e
wait -n "$YOLO_PID" "$WEB_PID"
STATUS=$?
set -e

exit "$STATUS"
