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
cd "$(dirname "$0")/.."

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
echo "set RPC_URL, STRIKE_CLUSTER=mainnet-beta, COLLATERAL_MINT, and the STRIKE_* limits first."
node keeper/dist/index.js init --series daily
node keeper/dist/index.js status

echo
echo "explorer: https://solscan.io/account/$PID"
echo "next: node keeper/dist/index.js e2e --series fast   # only after a dry run"