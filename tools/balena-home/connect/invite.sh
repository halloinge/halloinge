#!/usr/bin/env bash
# Operator helper. Keep the invitation off the command line and out of Git.
set -euo pipefail
umask 077
usage() {
  echo "Usage: bash invite.sh [--sticker | --keep-sticker FILE.txt | --cancel-sticker FILE.txt]" >&2
  exit 2
}
operator() {
  ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "${OMAT_CONNECT_SSH_TARGET:?Set OMAT_CONNECT_SSH_TARGET to user@host}" \
    "cd /srv/omat-connect && docker compose exec -T relay python enrollment.py $1"
}
case ${1:-} in
  --keep-sticker|--cancel-sticker)
    [[ $# == 2 ]] || usage
    action=keep-invite
    if [[ $1 == --cancel-sticker ]]; then action=cancel-invite; fi
    # Send the stored digest only. The plaintext stays in the private file.
    "${PYTHON:-python3}" -c '
import hashlib, re, sys
code = sys.stdin.buffer.read(64).strip()
if not re.fullmatch(rb"([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-){3}[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}", code):
    sys.exit("Invalid invitation file")
print(hashlib.sha256(code.replace(b"-", b"")).hexdigest())
' < "$2" | operator "$action"
    exit 0 ;;
  --sticker)
    [[ $# == 1 ]] || usage
    # Fail before requesting a live invitation if the PDF dependency is missing.
    "${PYTHON:-python3}" -c 'from reportlab.graphics.barcode.qr import QrCodeWidget'
    issue='invite --no-expiry' ;;
  '')
    [[ $# == 0 ]] || usage
    issue='invite --hours 168' ;;
  *) usage ;;
esac
dir="$HOME/.config/omat/connect"
mkdir -p "$dir"
file=$(mktemp "$dir/Einmalcode-XXXXXXXX")
operator "$issue" > "$file"
grep -Eq '^([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-){3}[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$' "$file"
test "$(wc -l < "$file")" -eq 1
mv "$file" "$file.txt"
printf '%s\n' "$file.txt"
if [[ ${1:-} == --sticker ]]; then
  "${PYTHON:-python3}" "$(dirname "$0")/sticker.py" "$file.txt"
fi
