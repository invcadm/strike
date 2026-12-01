#!/usr/bin/env bash
# Download + install Solana platform-tools for cargo-build-sbf (resumable; GitHub is slow/flaky from here).
set -euo pipefail
VER="${1:-v1.57}"
DEST="$HOME/.cache/solana/$VER"
URL="https://github.com/anza-xyz/platform-tools/releases/download/$VER/platform-tools-linux-x86_64.tar.bz2"
mkdir -p "$DEST/platform-tools"
cd "$DEST"
until curl -L --fail --retry 20 --retry-delay 5 --retry-all-errors -C - -o platform-tools.tar.bz2 "$URL"; do
  echo "retrying download..."; sleep 5
done
tar -xjf platform-tools.tar.bz2 -C platform-tools
ls platform-tools
echo "PLATFORM_TOOLS_OK $VER"
