#!/usr/bin/env bash
# Deploy Strike to MAINNET-BETA. Real SOL. One command, but it refuses to run unless
# you pass CONFIRM_MAINNET=1, because this spends real money and is hard to undo.
#
#   CONFIRM_MAINNET=1 wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/deploy-mainnet.sh
#
# Env:
#   STRIKE_RPC      RPC endpoint (default https://api.mainnet-beta.solana.com)
#   CONFIRM_MAINNET must be 1
set -eo pipefail

if [ "${CONFIRM_MAINNET:-0}" != "1" ]; then
  echo "refusing: this deploys to mainnet-beta and spends real SOL."
  echo "re-run with CONFIRM_MAINNET=1 after reading SECURITY.md and docs/mainnet.md."
  exit 3
fi

URL="${STRIKE_RPC:-https://api.mainnet-beta.solana.com}"
PID=7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC
USDC=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
EXPECTED_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d
cd "$(dirname "$0")/.."

if [ "${STRIKE_CLUSTER:-}" != "mainnet-beta" ]; then
  echo "refusing: STRIKE_CLUSTER must be mainnet-beta." >&2
  exit 2
fi
if [ "${COLLATERAL_MINT:-}" != "$USDC" ]; then
  echo "refusing: COLLATERAL_MINT must be mainnet USDC $USDC." >&2
  exit 2
fi
ACTUAL_GENESIS=$(solana genesis-hash -u "$URL")
if [ "$ACTUAL_GENESIS" != "$EXPECTED_GENESIS" ]; then
  echo "refusing: RPC genesis $ACTUAL_GENESIS is not mainnet-beta." >&2
  exit 2
fi

if [ ! -f target/deploy/strike.so ]; then
  echo "missing target/deploy/strike.so — run: anchor build --arch v0" >&2
  exit 2
fi
if [ ! -f target/deploy/strike-keypair.json ]; then
  echo "missing target/deploy/strike-keypair.json — copy keys/strike-program.json there." >&2
  exit 2
fi

PUB=$(solana-keygen pubkey keys/keeper.json)
SIZE=$(stat -c%s target/deploy/strike.so)
# rent-exempt per copy, 2 years, 3480 lamports/byte-year; deploy holds buffer + programdata
NEED=$(( (128 + SIZE) * 6960 * 2 + 100000000 ))
BAL=$(solana balance --lamports -u "$URL" "$PUB" | awk '{print $1}')

echo "wallet   $PUB"
echo "program  $PID  ($SIZE bytes)"
echo "rpc      $URL"
echo "balance  $(awk -v b="$BAL" 'BEGIN{printf "%.3f", b/1e9}') SOL, need ~$(awk -v n="$NEED" 'BEGIN{printf "%.3f", n/1e9}') SOL at peak"

if [ "$BAL" -lt "$NEED" ]; then
  SHORT=$(awk -v a="$BAL" -v n="$NEED" 'BEGIN{printf "%.2f", (n-a)/1e9}')
  echo "short by ~$SHORT SOL. Fund $PUB, then re-run." >&2
  exit 2
fi

echo "== deploy (solana program deploy; no IDL upload, no npm)"
solana program deploy target/deploy/strike.so \
  --program-id target/deploy/strike-keypair.json \
  --upgrade-authority keys/keeper.json \
  --url "$URL" 2>&1 | tail -5
solana program show "$PID" -u "$URL" | head -6

echo "== init config"
export RPC_URL="${RPC_URL:-$URL}"
export RPC_FALLBACK_URL="${RPC_FALLBACK_URL:-$URL}"
echo "keeper RPC_URL=$RPC_URL; genesis and mint are checked again before init."
node keeper/dist/index.js init --series daily
node keeper/dist/index.js status

echo
echo "explorer: https://solscan.io/account/$PID"
echo "next: verify config and authorities, then create one capped market. E2E is devnet-only."
