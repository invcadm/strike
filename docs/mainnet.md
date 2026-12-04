# Mainnet runbook

Status: **app in production; protocol not launched.** The web app and keeper point
at mainnet-beta, but the Strike program is not deployed, both keeper balances are
zero and there are no markets. Pyth historical backfill is configured but the
provider currently returns HTTP 429 for the supplied key, so backfill remains
unverified. Distributed RPC rate limiting uses private Railway Redis and the keeper
has a persistent `/data` volume. Do not describe this state as a live real-money
market launch.

This is the procedure and gate list for the actual protocol launch. The burner
wallet and SOL drip have been removed; read `SECURITY.md` for remaining gates.

## What differs from devnet

| | devnet | mainnet-beta |
|---|---|---|
| pm-AMM program | `GV1FMG…N16y` | **same** `GV1FMG…N16y` |
| Strike program | `7QuZhW…SqQaC` | **same id** (same keypair) |
| Collateral | mock USDC `3WQ8hC…MEWZ` | real USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` |
| Pyth push oracle | compat `pyt2F4…Cou` | core `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT` |
| Pyth receiver | compat `rec2HH…yHp` | core `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ` (program accepts both) |
| SOL drip / faucet | on | **must be disabled** |

The app resolves all of this from `NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta` (the
mint and Pyth oracle are chosen in `app/src/lib/config.ts`). Unknown values fail
closed to devnet.

## 1. Keys (do this before anything else)

Four separate roles:

- **Temporary deploy payer**: funded key used only for program upload/init. Never
  becomes admin or upgrade authority.
- **Keeper hot key**: separate, funded with only what it needs.
- **Config admin**: cold key or multisig PDA. Installed atomically during `init`.
- **Program upgrade authority**: cold key or multisig PDA. Installed immediately
  after deploy.

Program keypair: `keys/strike-program.json` → copy to
`target/deploy/strike-keypair.json` for the build. Never commit keypairs; `keys/`
and `.env*` are gitignored.

The deploy script refuses to run unless deployer, keeper, admin and upgrade
authority are distinct, both final addresses are repeated as confirmation
variables, and RPC genesis is mainnet-beta.

### Preflight and funding

```bash
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/mainnet-preflight.sh
```

Read-only: prints public keys, mainnet balances, whether the program exists, and
checks pm-AMM / USDC / Pyth. Fund the **temporary deploy payer** with **≥ 3.5 SOL**
for the peak (buffer + programdata). About 1.7 SOL is net after refunds. Fund the
keeper separately for transaction fees and seed capital.

### Incident controls

`pause` / `unpause` now require the current on-chain admin signer, not the keeper.
For a multisig admin, execute the same instruction through the multisig. The keeper
refuses if `STRIKE_ADMIN_KEYPAIR_JSON` does not match the current on-chain admin.

## 2. Build and deploy the program

```bash
# Windows host: run the toolchain in WSL
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build --arch v0

# Required before deployment; also export the reviewed settlement limits from §3.
export STRIKE_CLUSTER=mainnet-beta
export COLLATERAL_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
export MAINNET_DEPLOY_KEYPAIR=/secure/deployer.json
export MAINNET_UPGRADE_AUTHORITY=<cold-pubkey-or-multisig-pda>
export MAINNET_UPGRADE_AUTHORITY_CONFIRM=<same-value>
export MAINNET_CONFIG_ADMIN=<cold-pubkey-or-multisig-pda>
export MAINNET_CONFIG_ADMIN_CONFIRM=<same-value>

# mainnet SOL budget: ~3.5 SOL peak while the buffer exists, ~1.7 SOL net after refund
CONFIRM_MAINNET=1 wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/deploy-mainnet.sh
```

`scripts/deploy-devnet.sh` is devnet-only; use `scripts/deploy-mainnet.sh` (it
checks the balance, deploys with `solana program deploy`, then runs `init`).

## 3. Init the settlement config

Settlement limits are copied into each market at creation, but global config is
**admin-mutable**. Treat it as locked after `init`: changing `pm_amm_program` or
collateral can break existing markets. Set and verify limits deliberately:

```bash
export RPC_URL=https://api.mainnet-beta.solana.com
export STRIKE_CLUSTER=mainnet-beta
export COLLATERAL_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
export KEEPER_KEYPAIR_JSON='[...]'        # hot key, not the admin
export STRIKE_INIT_PAYER_KEYPAIR_JSON=/secure/deployer.json
export STRIKE_CONFIG_ADMIN=<cold-pubkey-or-multisig-pda>
export STRIKE_BUCKET_SECS=120
export STRIKE_BUCKET_COUNT=15
export STRIKE_MIN_FILLED=12
export STRIKE_MAX_CONF_BPS=25
export STRIKE_SETTLE_GRACE_SECS=60
export STRIKE_FALLBACK_DELAY_SECS=21600   # 6h
node keeper/dist/index.js init --series daily
node keeper/dist/index.js verify-config --series daily
```

The keeper validates every value, refuses if mainnet admin/payer reuse operational
keys, and verifies the deployed config against the reviewed environment.

## 4. Keeper spend limits

| Env | Mainnet default | Meaning |
|---|---|---|
| `STRIKE_SEED_USDC` | 250 (daily) / 25 (fast) | USDC per market seed |
| `STRIKE_MAX_SEED_USDC` | 500 / 50 | hard ceiling; `init`/create refuses above it |
| `STRIKE_DAILY_SEED_CAP_USDC` | 2000 | total seeded per UTC day |
| `STRIKE_MAX_STRIKES` | 4 | markets per series |
| `STRIKE_AUTHORITY_TOPUP` | 0.06 SOL | rent per market |
| `STRIKE_MAX_AUTHORITY_TOPUP` | 0.2 SOL | hard ceiling |

The daily seed counter and pending deposits live in the persistent ledgers, so a
restart does not reset the cap. Keep the keeper wallet's USDC balance itself at or
below the daily cap you can afford.

Set `STRIKE_PENDING_SEEDS_PATH` and `STRIKE_SPEND_LEDGER_PATH` on a persistent,
keeper-writable volume (defaults under `keeper/`). Deposit receipts are written
**before** submission and recovered by signature before any later deposit. Spend
is idempotent per UTC day and market, so restarting does not reset the daily cap.
Losing the pending file while a deposit is unresolved removes duplicate-spend
protection; do not run multiple keeper writers against one ledger.

### Oracle recovery

Set `PYTH_CORE_API_KEY` (preferred) or `PYTH_API_KEY` to enable signed historical
backfill (default endpoint `https://pyth.dourolabs.app/hermes`; override with
`PYTH_HERMES_URL`). The key must entitle **Pyth Core/Hermes price updates**; a
Pyth Pro-only key returns HTTP 429 on this endpoint. Every minute
the keeper fills missing completed buckets by posting a verified historical Pyth
update through the receiver and calling `record_observation` atomically. Without
the key, backfill is disabled and liveness depends on the push feed and keeper
uptime.

## 5. App

```bash
NEXT_PUBLIC_RPC_URL=/api/rpc                          # browser always uses the same-origin proxy
NEXT_PUBLIC_SOLANA_CLUSTER=mainnet-beta
NEXT_PUBLIC_GITHUB_URL=https://github.com/...
RPC_UPSTREAM_URL=https://api.mainnet-beta.solana.com   # server-only; put a keyed provider here
```

- The browser always calls `${window.location.origin}/api/rpc`, so localhost,
  preview URLs and custom domains work without CORS. `NEXT_PUBLIC_RPC_URL` is
  only the SSR fallback / cluster hint.
- A keyed provider URL must never be in `NEXT_PUBLIC_*`; `RPC_UPSTREAM_URL` stays
  server-side.
- `NEXT_PUBLIC_*` is inlined at build time, so set it before the image build.
- The app uses `@solana/wallet-adapter` (Phantom/Solflare + Wallet Standard);
  users sign every transaction in their own wallet. There is no server-side hot
  wallet and no `/api/drip` route any more.

## 6. Verify

```bash
node scripts/verify-settlement.cjs      # recomputes every verdict from chain
node scripts/metrics.cjs
node keeper/dist/index.js status
```

Open a settled market's `/proof/<pm-market>` and confirm the buckets, median and
pm-AMM's `winning_side` agree.

## 7. Launch gate (all must be true)

- [x] Burner/localStorage wallet removed; real wallet connected.
- [x] Faucet + `/api/drip` removed from the mainnet build.
- [ ] Admin/upgrade key is multisig or offline; keeper key is separate.
- [ ] Program deployed and `init` limits reviewed (see §3).
- [ ] Keeper funded, spend caps set, `status` green.
- [ ] Dependency audit: only accepted risks remain (see `SECURITY.md`).
- [ ] Legal/compliance review completed.
- [ ] Incident/rollback plan written: who can `set_paused`, who can upgrade.

## Rollback

`set_paused` stops new activity without redeploying. `fallback_settle` is the
per-market escape hatch and is logged. There is no automatic rollback of a
settled market; treat `init` config and the deploy as one-way.