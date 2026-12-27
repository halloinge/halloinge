#!/bin/sh
set -eu

# The upstream entrypoint drops privileges before reading the password files.
for file in /data/configdb/root-password /run/db-login/password; do
  if [ ! -f "$file" ]; then
    if [ -e /data/db/WiredTiger ]; then
      echo "Database already exists. Restore its credential volumes." >&2
      exit 1
    fi
    (umask 077; openssl rand -hex 32 > "$file.tmp")
    chown mongodb:mongodb "$file.tmp"
    mv "$file.tmp" "$file"
  fi
  grep -Eq '^[0-9a-f]{64}$' "$file" || exit 1
done
export MONGO_INITDB_ROOT_USERNAME=root
export MONGO_INITDB_ROOT_PASSWORD_FILE=/data/configdb/root-password
exec /usr/local/bin/docker-entrypoint.sh "$@"
