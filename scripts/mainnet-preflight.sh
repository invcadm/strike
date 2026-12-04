#!/usr/bin/env bash
# Read-only mainnet readiness check. Never prints secret key material.
#   wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/mainnet-preflight.sh
set -uo pipefail

URL="${STRIKE_RPC:-https://api.mainnet-beta.solana.com}"
PID=7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC
PM_AMM=GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y
USDC=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
EXPECTED_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d
DEPLOY_KEYPAIR="${MAINNET_DEPLOY_KEYPAIR:-}"
KEEPER_KEYPAIR="${KEEPER_KEYPAIR:-keys/keeper.json}"
CONFIG_ADMIN="${MAINNET_CONFIG_ADMIN:-}"
UPGRADE_AUTHORITY="${MAINNET_UPGRADE_AUTHORITY:-}"
FAIL=0
cd "$(dirname "$0")/.."

echo "rpc: $URL"
solana --version
ACTUAL_GENESIS=$(solana genesis-hash -u "$URL" 2>/dev/null)
if [ "$ACTUAL_GENESIS" = "$EXPECTED_GENESIS" ]; then
  echo "genesis: mainnet-beta OK"
else
  echo "genesis: FAIL expected $EXPECTED_GENESIS, got ${ACTUAL_GENESIS:-unavailable}" >&2
  FAIL=1
fi
echo

echo "== key roles (public keys only) =="
if [ -n "$DEPLOY_KEYPAIR" ] && [ -f "$DEPLOY_KEYPAIR" ]; then
  DEPLOY_PUB=$(solana-keygen pubkey "$DEPLOY_KEYPAIR")
  printf '%-28s %s\n' "temporary deploy" "$DEPLOY_PUB"
else
  DEPLOY_PUB=""
  echo "temporary deploy             NOT SET (MAINNET_DEPLOY_KEYPAIR)"
  FAIL=1
fi
if [ -f "$KEEPER_KEYPAIR" ]; then
  KEEPER_PUB=$(solana-keygen pubkey "$KEEPER_KEYPAIR")
  printf '%-28s %s\n' "hot keeper" "$KEEPER_PUB"
else
  KEEPER_PUB=""
  echo "hot keeper                   MISSING ($KEEPER_KEYPAIR)"
  FAIL=1
fi
printf '%-28s %s\n' "final Config.admin" "${CONFIG_ADMIN:-NOT SET}"
printf '%-28s %s\n' "final upgrade authority" "${UPGRADE_AUTHORITY:-NOT SET}"
if [ -z "$CONFIG_ADMIN" ] || [ -z "$UPGRADE_AUTHORITY" ]; then FAIL=1; fi
if [ -n "$DEPLOY_PUB" ] && [ -n "$KEEPER_PUB" ] && [ "$DEPLOY_PUB" = "$KEEPER_PUB" ]; then
  echo "key separation: FAIL deploy payer equals keeper" >&2
  FAIL=1
fi
if [ -n "$DEPLOY_PUB" ] && { [ "$CONFIG_ADMIN" = "$DEPLOY_PUB" ] || [ "$CONFIG_ADMIN" = "$KEEPER_PUB" ]; }; then
  echo "key separation: FAIL Config.admin reuses operational key" >&2
  FAIL=1
fi
if [ -n "$DEPLOY_PUB" ] && { [ "$UPGRADE_AUTHORITY" = "$DEPLOY_PUB" ] || [ "$UPGRADE_AUTHORITY" = "$KEEPER_PUB" ]; }; then
  echo "key separation: FAIL upgrade authority reuses operational key" >&2
  FAIL=1
fi
echo

echo "== balances =="
if [ -n "$DEPLOY_PUB" ]; then
  lam=$(solana balance --lamports -u "$URL" "$DEPLOY_PUB" 2>/dev/null | awk '{print $1}')
  printf '%-28s %14s lamports  (%.4f SOL)\n' "temporary deploy" "${lam:-0}" "$(awk -v b="${lam:-0}" 'BEGIN{print b/1e9}')"
fi
if [ -n "$KEEPER_PUB" ]; then
  lam=$(solana balance --lamports -u "$URL" "$KEEPER_PUB" 2>/dev/null | awk '{print $1}')
  printf '%-28s %14s lamports  (%.4f SOL)\n' "hot keeper" "${lam:-0}" "$(awk -v b="${lam:-0}" 'BEGIN{print b/1e9}')"
  usdc=$(spl-token balance "$USDC" --owner "$KEEPER_PUB" -u "$URL" 2>/dev/null || echo 0)
  printf '%-28s %14s USDC\n' "keeper collateral" "$usdc"
fi
echo

echo "== build artifacts =="
ls -l target/deploy/strike.so target/deploy/strike-keypair.json 2>/dev/null || echo "MISSING: build the program with anchor build --arch v0"
if [ -f target/deploy/strike-keypair.json ]; then
  pub=$(solana-keygen pubkey target/deploy/strike-keypair.json)
  if [ "$pub" = "$PID" ]; then echo "program keypair matches $PID"; else echo "MISMATCH: keypair is $pub, expected $PID" >&2; FAIL=1; fi
fi
if [ -f target/deploy/strike.so ] && [ -n "$DEPLOY_PUB" ]; then
  SIZE=$(stat -c%s target/deploy/strike.so)
  NEED=$(( (128 + SIZE) * 6960 * 2 + 100000000 ))
  BAL=$(solana balance --lamports -u "$URL" "$DEPLOY_PUB" | awk '{print $1}')
  if [ "${BAL:-0}" -lt "$NEED" ]; then
    echo "deploy funding: FAIL need ~$(awk -v n="$NEED" 'BEGIN{printf "%.3f", n/1e9}') SOL at peak" >&2
    FAIL=1
  else
    echo "deploy funding: OK for ~$(awk -v n="$NEED" 'BEGIN{printf "%.3f", n/1e9}') SOL peak"
  fi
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
solana account 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE -u "$URL" 2>&1 | head -6
echo

if [ "$FAIL" -ne 0 ]; then
  echo "PREFLIGHT: NOT READY" >&2
  exit 1
fi
echo "PREFLIGHT: READY"
