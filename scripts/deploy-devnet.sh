#!/usr/bin/env bash
# One command: deploy Strike to devnet, then init Config. Refuses politely if SOL is short.
#   wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/deploy-devnet.sh
set -eo pipefail
URL="${STRIKE_RPC:-https://api.devnet.solana.com}"
PID=7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC
cd "$(dirname "$0")/.."

PUB=$(solana-keygen pubkey keys/keeper.json)
SIZE=$(stat -c%s target/deploy/strike.so)
# rent-exempt per copy, 2 years, 3480 lamports/byte-year; deploy holds buffer + programdata
NEED=$(( (128 + SIZE) * 6960 * 2 + 100000000 ))   # peak + fees/market headroom
BAL=$(solana balance --lamports -u "$URL" "$PUB" | awk '{print $1}')

echo "wallet  $PUB"
echo "program $PID  ($SIZE bytes)"
echo "balance $(awk -v b="$BAL" 'BEGIN{printf "%.3f", b/1e9}') SOL, need ~$(awk -v n="$NEED" 'BEGIN{printf "%.3f", n/1e9}') SOL at peak"

if [ "$BAL" -lt "$NEED" ]; then
  SHORT=$(awk -v a="$BAL" -v n="$NEED" 'BEGIN{printf "%.2f", (n-a)/1e9}')
  echo
  echo "Short by ~$SHORT SOL. Fund $PUB at https://faucet.solana.com (Devnet, GitHub sign-in),"
  echo "then re-run this script. After deploy, rent drops back: net cost ~$(
    awk -v s="$SIZE" 'BEGIN{printf "%.2f", (128+s)*6960/1e9}') SOL."
  exit 2
fi

solana config set --url "$URL" >/dev/null
echo "== deploy (solana program deploy; no IDL upload, no npm)"
solana program deploy target/deploy/strike.so \
  --program-id target/deploy/strike-keypair.json \
  --upgrade-authority keys/keeper.json \
  --url "$URL" 2>&1 | tail -5
solana program show "$PID" -u "$URL" | head -6

echo "== init config"
node keeper/dist/index.js init --series daily
node keeper/dist/index.js status

echo
echo "explorer: https://solscan.io/account/$PID?cluster=devnet"
echo "next: node keeper/dist/index.js e2e --series fast"