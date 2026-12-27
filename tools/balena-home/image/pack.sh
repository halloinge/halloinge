#!/usr/bin/env bash
set -euo pipefail
work=${1:?Missing scratch directory}
destination=${2:?Missing destination}
filename=Omat-Lokal-Dell-7320.img.gz
if grep -q '"name": "inge-universal"' "$work/apps.json"; then
  filename=Hallo-Inge-Universal-Dell-7320.img.gz
elif grep -q '"name": "omat-connect"' "$work/apps.json"; then
  filename=Omat-Connect-Dell-7320.img.gz
fi
test -s "$work/omat-lokal.img"
test ! -e "$destination/$filename"
test ! -e "$destination/$filename.part"
umask 077
docker run --rm --network none -v "$work/omat-lokal.img:/input.img:ro" omat-local-imgtools:7320 \
  pigz -n -5 -p 6 -c /input.img > "$destination/$filename.part"
# Read the entire compressed stream back, including all sparse areas.
raw=$(shasum -a 256 "$work/omat-lokal.img" | cut -d' ' -f1)
restored=$(gzip -dc "$destination/$filename.part" | shasum -a 256 | cut -d' ' -f1)
test "$raw" = "$restored"
cd "$destination"
mv "$filename.part" "$filename"
shasum -a 256 "$filename" > SHA256SUMS
printf '%s  %s\n' "$raw" "${filename%.gz}" > raw-image.sha256
shasum -a 256 -c SHA256SUMS
