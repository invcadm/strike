#!/usr/bin/env bash
# Run a command in WSL with the Strike toolchain on PATH, from the repo root.
#   wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build
set -eo pipefail
source "$HOME/.cargo/env"
# Node 24: litesvm's linux napi binding aborts with std::bad_alloc on Node 22 (litesvm#171).
export PATH="$HOME/node24/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:$PATH"
cd "$(dirname "$0")/.."
exec "$@"
