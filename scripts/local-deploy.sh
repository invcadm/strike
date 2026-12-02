#!/usr/bin/env bash
# Deploy Strike to a LOCAL validator (free SOL) in one session, to measure the real cost
# and validate the deploy path without devnet SOL.
set -eo pipefail
export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:$PATH"
cd "$(dirname "$0")/.."
URL=http://127.0.0.1:8899
PID=7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC

solana-keygen new --no-bip39-passphrase --silent --force -o "$HOME/.config/solana/id.json" >/dev/null
solana config set --url "$URL" >/dev/null

pkill -f solana-test-validator >/dev/null 2>&1 || true
sleep 1
nohup solana-test-validator --reset --quiet \
  --url https://api.devnet.solana.com \
  --clone-upgradeable-program GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y \
  --clone metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s \
  --clone-upgradeable-program rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp \
  >/tmp/validator.log 2>&1 &
for i in $(seq 1 60); do solana cluster-version -u "$URL" >/dev/null 2>&1 && break; sleep 1; done
solana cluster-version -u "$URL"

PUB=$(solana-keygen pubkey keys/keeper.json)
solana airdrop 500 "$PUB" -u "$URL" >/dev/null
echo "keeper balance: $(solana balance "$PUB" -u "$URL")"

echo "== program size"
stat -c%s target/deploy/strike.so
echo "rent for that size:"
python3 - "$(stat -c%s target/deploy/strike.so)" <<'EOF'
import sys
size=int(sys.argv[1])
# rent exempt: (128 + size) bytes * 6960 lamports/byte-years * 2 years
print(f"  {(128+size)*6960*2/1e9:.3f} SOL per copy (buffer + programdata = ~2x during deploy)")
EOF

echo "== deploy"
anchor deploy --provider.cluster "$URL" 2>&1 | tail -6

echo "== result"
solana program show "$PID" -u "$URL" | head -6

echo "== real-validator smoke (config, create, pre-funded PDA)"
node scripts/local-smoke.cjs "$URL"
