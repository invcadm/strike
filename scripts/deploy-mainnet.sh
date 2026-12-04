#!/usr/bin/env bash
# Deploy Strike to MAINNET-BETA. Real SOL. Refuses without explicit confirmations.
#
#   CONFIRM_MAINNET=1 \
#   MAINNET_DEPLOY_KEYPAIR=/secure/deployer.json \
#   MAINNET_UPGRADE_AUTHORITY=<cold-pubkey-or-multisig-pda> \
#   MAINNET_UPGRADE_AUTHORITY_CONFIRM=<same-value> \
#   MAINNET_CONFIG_ADMIN=<cold-pubkey-or-multisig-pda> \
#   MAINNET_CONFIG_ADMIN_CONFIRM=<same-value> \
#   STRIKE_CLUSTER=mainnet-beta \
#   COLLATERAL_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v \
#   wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/deploy-mainnet.sh
#
# The deployer is temporary and must differ from keeper, Config.admin and upgrade
# authority. Upgrade authority is handed to the final address immediately after deploy.
set -eo pipefail

if [ "${CONFIRM_MAINNET:-0}" != "1" ]; then
  echo "refusing: this deploys to mainnet-beta and spends real SOL." >&2
  echo "re-run with CONFIRM_MAINNET=1 after reading SECURITY.md and docs/mainnet.md." >&2
  exit 3
fi

URL="${STRIKE_RPC:-https://api.mainnet-beta.solana.com}"
PID=7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC
USDC=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
EXPECTED_GENESIS=5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d
DEPLOY_KEYPAIR="${MAINNET_DEPLOY_KEYPAIR:-}"
UPGRADE_AUTHORITY="${MAINNET_UPGRADE_AUTHORITY:-}"
CONFIG_ADMIN="${MAINNET_CONFIG_ADMIN:-}"
KEEPER_KEYPAIR="${KEEPER_KEYPAIR:-keys/keeper.json}"
cd "$(dirname "$0")/.."

if [ "${STRIKE_CLUSTER:-}" != "mainnet-beta" ]; then
  echo "refusing: STRIKE_CLUSTER must be mainnet-beta." >&2
  exit 2
fi
if [ "${COLLATERAL_MINT:-}" != "$USDC" ]; then
  echo "refusing: COLLATERAL_MINT must be mainnet USDC $USDC." >&2
  exit 2
fi
if [ -z "$DEPLOY_KEYPAIR" ] || [ ! -f "$DEPLOY_KEYPAIR" ]; then
  echo "refusing: set MAINNET_DEPLOY_KEYPAIR to a funded one-time deploy keypair." >&2
  exit 2
fi
if ! [[ "$UPGRADE_AUTHORITY" =~ ^[1-9A-HJ-NP-Za-km-z]{32,44}$ ]]; then
  echo "refusing: MAINNET_UPGRADE_AUTHORITY must be a cold pubkey or multisig PDA." >&2
  exit 2
fi
if [ "${MAINNET_UPGRADE_AUTHORITY_CONFIRM:-}" != "$UPGRADE_AUTHORITY" ]; then
  echo "refusing: repeat the final upgrade authority in MAINNET_UPGRADE_AUTHORITY_CONFIRM." >&2
  exit 2
fi
if ! [[ "$CONFIG_ADMIN" =~ ^[1-9A-HJ-NP-Za-km-z]{32,44}$ ]]; then
  echo "refusing: MAINNET_CONFIG_ADMIN must be a cold pubkey or multisig PDA." >&2
  exit 2
fi
if [ "${MAINNET_CONFIG_ADMIN_CONFIRM:-}" != "$CONFIG_ADMIN" ]; then
  echo "refusing: repeat the final Config.admin in MAINNET_CONFIG_ADMIN_CONFIRM." >&2
  exit 2
fi

DEPLOY_PUB=$(solana-keygen pubkey "$DEPLOY_KEYPAIR")
KEEPER_PUB=$(solana-keygen pubkey "$KEEPER_KEYPAIR")
if [ "$DEPLOY_PUB" = "$KEEPER_PUB" ]; then
  echo "refusing: deploy key must differ from hot keeper." >&2
  exit 2
fi
if [ "$CONFIG_ADMIN" = "$KEEPER_PUB" ] || [ "$CONFIG_ADMIN" = "$DEPLOY_PUB" ]; then
  echo "refusing: Config.admin must differ from keeper and temporary deploy key." >&2
  exit 2
fi
if [ "$UPGRADE_AUTHORITY" = "$KEEPER_PUB" ] || [ "$UPGRADE_AUTHORITY" = "$DEPLOY_PUB" ]; then
  echo "refusing: upgrade authority must differ from keeper and temporary deploy key." >&2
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

SIZE=$(stat -c%s target/deploy/strike.so)
# rent-exempt per copy, 2 years, 3480 lamports/byte-year; deploy holds buffer + programdata
NEED=$(( (128 + SIZE) * 6960 * 2 + 100000000 ))
BAL=$(solana balance --lamports -u "$URL" "$DEPLOY_PUB" | awk '{print $1}')

echo "deployer $DEPLOY_PUB (temporary)"
echo "keeper   $KEEPER_PUB (hot, separate)"
echo "admin    $CONFIG_ADMIN (cold/multisig)"
echo "upgrade  $UPGRADE_AUTHORITY (cold/multisig)"
echo "program  $PID ($SIZE bytes)"
echo "rpc      $URL"
echo "balance  $(awk -v b="$BAL" 'BEGIN{printf "%.3f", b/1e9}') SOL, need ~$(awk -v n="$NEED" 'BEGIN{printf "%.3f", n/1e9}') SOL at peak"

if [ "$BAL" -lt "$NEED" ]; then
  SHORT=$(awk -v a="$BAL" -v n="$NEED" 'BEGIN{printf "%.2f", (n-a)/1e9}')
  echo "short by ~$SHORT SOL. Fund $DEPLOY_PUB, then re-run." >&2
  exit 2
fi

echo "== deploy (temporary deploy authority)"
solana program deploy target/deploy/strike.so \
  --program-id target/deploy/strike-keypair.json \
  --upgrade-authority "$DEPLOY_KEYPAIR" \
  --url "$URL" 2>&1 | tail -5

echo "== hand upgrade authority to final cold/multisig address"
solana program set-upgrade-authority "$PID" \
  --new-upgrade-authority "$UPGRADE_AUTHORITY" \
  --upgrade-authority "$DEPLOY_KEYPAIR" \
  --skip-new-upgrade-authority-signer-check \
  --url "$URL"
solana program show "$PID" -u "$URL" | head -8

echo "== init config with final admin installed atomically"
export RPC_URL="${RPC_URL:-$URL}"
export RPC_FALLBACK_URL="${RPC_FALLBACK_URL:-$URL}"
unset KEEPER_KEYPAIR_JSON STRIKE_ADMIN_KEYPAIR_JSON
export KEEPER_KEYPAIR
export STRIKE_INIT_PAYER_KEYPAIR_JSON="$DEPLOY_KEYPAIR"
export STRIKE_CONFIG_ADMIN="$CONFIG_ADMIN"
node keeper/dist/index.js init --series daily
node keeper/dist/index.js verify-config --series daily
node keeper/dist/index.js status

echo
echo "explorer: https://solscan.io/account/$PID"
echo "next: verify on-chain admin/upgrade authority, then create one capped market. E2E is devnet-only."
