#!/bin/bash
source /scripts/parts.sh
part "$image" resin-boot -
fsck.fat -n "$loop"
for name in resin-rootA resin-state resin-data; do
  part "$image" "$name" -
  e2fsck -fn "$loop"
done
