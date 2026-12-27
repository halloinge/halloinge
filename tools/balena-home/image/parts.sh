# Only attach loop devices backed by regular files, never a physical drive.
set -Eeuo pipefail
image=/work/omat-lokal.img
loops=()
mounts=()
cleanup() {
  set +e
  if [[ -n ${daemon:-} ]]; then kill "$daemon"; wait "$daemon"; fi
  for path in "${mounts[@]}"; do umount -l "$path"; done
  for loop in "${loops[@]}"; do losetup -d "$loop"; done
}
trap cleanup EXIT
part() {
  local file=$1 name=$2 path=$3 mode=${4:-ro} start size
  local opts=()
  test -f "$file" && test ! -L "$file"
  if [[ $mode == ro ]]; then opts=(-r); else test "$file" = "$image"; fi
  read -r start size < <(sfdisk --json "$file" | jq -er --arg name "$name" \
    '.partitiontable | select(.sectorsize==512) | .partitions[] | select(.name==$name) | [.start,.size] | @tsv')
  loop=$(losetup "${opts[@]}" --find --show --offset "$((start*512))" --sizelimit "$((size*512))" "$file")
  [[ "$loop" =~ ^/dev/loop[0-9]+$ ]]
  loops=("$loop" "${loops[@]}")
  if [[ $path != - ]]; then mount_part "$path" "$mode"; fi
}
mount_part() {
  mkdir -p "$1"
  mount -o "$2" "$loop" "$1"
  mounts=("$1" "${mounts[@]}")
}
