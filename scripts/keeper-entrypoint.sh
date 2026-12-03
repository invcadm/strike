#!/bin/sh
set -eu

# Railway mounts a fresh volume as root. Fix only the ledger volume, then drop
# privileges permanently before running the keeper.
if [ "$(id -u)" = "0" ]; then
  mkdir -p /data
  chown -R node:node /data
  exec gosu node "$@"
fi

exec "$@"
