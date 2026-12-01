#!/usr/bin/env bash
# One-shot WSL toolchain setup for Strike: Rust, Solana (Agave) CLI, Anchor 1.0.1, Node 22 + pnpm.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

echo "== apt"
apt-get update -o Acquire::Retries=3
apt-get install -y -o Acquire::Retries=3 build-essential pkg-config libssl-dev libudev-dev

echo "== rust"
if ! command -v rustup >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
fi
source "$HOME/.cargo/env"
rustup default stable

echo "== solana (agave)"
if ! command -v solana >/dev/null 2>&1; then
  sh -c "$(curl -sSfL https://release.anza.xyz/v3.0.14/install)"
fi
export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
grep -q 'solana/install/active_release' "$HOME/.bashrc" || \
  echo 'export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"' >> "$HOME/.bashrc"
solana --version

echo "== anchor 1.0.1 (avm)"
if ! command -v avm >/dev/null 2>&1; then
  cargo install --git https://github.com/solana-foundation/anchor avm --tag v1.0.1 --locked --force
fi
avm install 1.0.1
avm use 1.0.1
anchor --version

echo "== node"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node --version

echo "TOOLCHAIN_OK"
