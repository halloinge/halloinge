#!/usr/bin/env bash
set -euo pipefail

script_directory="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
deviceapp_directory="$(cd "${script_directory}/.." && pwd)"
source_directory="${deviceapp_directory}/windows-kiosk"
output_file="${deviceapp_directory}/public/downloads/OMAT-Windows-Kiosk-Launcher.zip"
files=(
  "Start-OMAT-Kiosk.cmd"
  "OMAT-Wifi-Helper.ps1"
  "Stop-OMAT-Wifi-Helper.cmd"
  "Remove-OMAT-Policies.cmd"
  "README.txt"
)

for file in "${files[@]}"; do
  test -f "${source_directory}/${file}"
done

mkdir -p "$(dirname "${output_file}")"
(
  cd "${source_directory}"
  zip -X -j -q -FS "${output_file}" "${files[@]}"
)

echo "Built ${output_file}"
