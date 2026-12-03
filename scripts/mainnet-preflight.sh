#!/usr/bin/env bash
# Read-only mainnet readiness check. Never prints secret key material.
#   wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/mainnet-preflight.sh
set -uo pipefail

URL="${STRIKE_RPC:-https://api.mainnet-beta.solana.com}"
PID=7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC
PM_AMM=GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y
USDC=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
cd "$(dirname "$0")/.."

echo "rpc: $URL"
solana --version
echo

echo "== keypairs (public keys only) =="
for f in keys/keeper.json keys/strike-program.json keys/drip.json; do
  [ -e "$f" ] || continue
  pub=$(solana-keygen pubkey "$f" 2>/dev/null || echo "?")
  printf '%-30s %s\n' "$f" "$pub"
done
echo

echo "== balances =="
for f in keys/keeper.json keys/strike-program.json keys/drip.json; do
  [ -e "$f" ] || continue
  pub=$(solana-keygen pubkey "$f")
  lam=$(solana balance --lamports -u "$URL" "$pub" 2>/dev/null | awk '{print $1}')
  lam=${lam:-0}
  printf '%-30s %14s lamports  (%.4f SOL)\n' "$f" "$lam" "$(awk -v b="$lam" 'BEGIN{print b/1e9}')"
done
echo

echo "== build artifacts =="
ls -l target/deploy/strike.so target/deploy/strike-keypair.json 2>/dev/null || echo "MISSING: build the program with anchor build --arch v0"
if [ -f target/deploy/strike-keypair.json ]; then
  pub=$(solana-keygen pubkey target/deploy/strike-keypair.json)
  if [ "$pub" = "$PID" ]; then echo "program keypair matches $PID"; else echo "MISMATCH: keypair is $pub, expected $PID"; fi
fi
echo

echo "== Strike program on mainnet =="
solana program show "$PID" -u "$URL" 2>&1 | head -8
echo

echo "== pm-AMM program on mainnet =="
solana account "$PM_AMM" -u "$URL" 2>&1 | head -6
echo

echo "== USDC mint on mainnet =="
solana account "$USDC" -u "$URL" 2>&1 | head -6
echo

echo "== mainnet SOL price (Pyth core push feed) =="
# SOL/USD feed id; core push oracle derives the account.
echo "feed: ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d"
echo "expected core feed account: 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"
solana account 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE -u "$URL" 2>&1 | head -6
