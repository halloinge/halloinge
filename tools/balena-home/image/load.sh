#!/bin/bash
source /scripts/parts.sh
part "$image" resin-data /data rw
# Use a private, offline daemon rooted exclusively in the image. No host socket.
mkdir -p /work/load-tmp
export DOCKER_TMPDIR=/work/load-tmp
dockerd --storage-driver=overlay2 --data-root /data/docker --bridge=none --iptables=false \
  --ip-forward=false --ip-masq=false > /tmp/daemon.log 2>&1 &
daemon=$!
for i in {1..60}; do
  if docker info >/dev/null 2>&1; then break; fi
  if ! kill -0 "$daemon"; then tail -20 /tmp/daemon.log; exit 1; fi
  sleep 1
done
if [[ $1 == load ]]; then
  docker load
elif [[ $1 == finalize ]]; then
  jq -e '.apps | length==1' /work/apps.json >/dev/null
  while read -r ref; do
    test "$(docker image inspect -f '{{.Architecture}}' "$ref")" = amd64
  done < <(jq -r '.apps[].releases[].services[].image' /work/apps.json)
  cp /work/apps.json /data/apps.json
  if jq -e '.apps[].releases[].services.connect.environment.OMAT_CONNECT_HOST' /data/apps.json >/dev/null; then
    install -D -m 600 /provision/token /data/docker/volumes/7320_connect-key/_data/token
  fi
  test "$(docker ps -aq | wc -l)" = 0
fi
docker images --format '{{.Repository}} {{.ID}} {{.Size}}'
kill "$daemon"; wait "$daemon"; unset daemon
# No network or daemon-specific identity from the build VM is needed on the Dell.
rm -f /data/docker/network/files/local-kv.db /data/docker/key.json /data/docker/engine-id
sync
df -h /data
