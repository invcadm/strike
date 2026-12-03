# Mainnet runbook

Status: **not launched.** This is the procedure and the gate list for a public
mainnet-beta launch. The burner wallet and the SOL drip have been removed; read
`SECURITY.md` for the remaining gate items.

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

- **Upgrade authority + admin**: a multisig or offline key. Not the keeper.
- **Keeper hot key**: separate, funded with only what it needs.
- Program keypair: `keys/strike-program.json` → copy to
  `target/deploy/strike-keypair.json` for the build.
- Never commit keypairs. `keys/` and `.env*` are gitignored.

### Preflight and funding

```bash
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/mainnet-preflight.sh
```

Read-only: prints public keys, mainnet balances, whether the program exists, and
checks pm-AMM / USDC / Pyth. If it reports 0 SOL, fund the deploy wallet before
continuing.

Fund the deploy wallet (`keys/keeper.json`, `F9kanpnEoV7yBvqnWyPPoPDZ9SX8G6N5EVqm8vjuTqpe`)
with **≥ 3.5 SOL** for the peak (buffer + programdata). About 1.7 SOL is net after
the buffer refunds; keep headroom for `init` and the first markets.

### Rotate the hot key and pause

After `init`, the keeper key is both admin and market creator. Rotate the admin to a
cold key, then move the program upgrade authority:

```bash
node keeper/dist/index.js set-admin <COLD_PUBKEY>
solana program set-upgrade-authority 7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC \
  --new-upgrade-authority <COLD_PUBKEY> --upgrade-authority keys/keeper.json
```

Incident controls: `node keeper/dist/index.js pause` / `unpause`.

## 2. Build and deploy the program

```bash
# Windows host: run the toolchain in WSL
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build --arch v0

# mainnet SOL budget: ~3.5 SOL peak while the buffer exists, ~1.7 SOL net after refund
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/deploy-mainnet.sh
```

`scripts/deploy-devnet.sh` is devnet-only; use `scripts/deploy-mainnet.sh` (it
checks the balance, deploys with `solana program deploy`, then runs `init`).

## 3. Init the settlement config

Config is **immutable after `init`** (`update_config` only covers a few fields),
so set the limits deliberately:

```bash
export RPC_URL=https://api.mainnet-beta.solana.com
export STRIKE_CLUSTER=mainnet-beta
export COLLATERAL_MINT=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
export KEEPER_KEYPAIR_JSON='[...]'        # hot key, not the admin
export STRIKE_BUCKET_SECS=120
export STRIKE_BUCKET_COUNT=15
export STRIKE_MIN_FILLED=12
export STRIKE_MAX_CONF_BPS=25
export STRIKE_SETTLE_GRACE_SECS=60
export STRIKE_FALLBACK_DELAY_SECS=21600   # 6h
node keeper/dist/index.js init --series daily
```

The keeper validates every value and refuses to start if one is out of range or
if the seed exceeds its ceiling.

## 4. Keeper spend limits

| Env | Mainnet default | Meaning |
|---|---|---|
| `STRIKE_SEED_USDC` | 250 (daily) / 25 (fast) | USDC per market seed |
| `STRIKE_MAX_SEED_USDC` | 500 / 50 | hard ceiling; `init`/create refuses above it |
| `STRIKE_DAILY_SEED_CAP_USDC` | 2000 | total seeded per UTC day |
| `STRIKE_MAX_STRIKES` | 4 | markets per series |
| `STRIKE_AUTHORITY_TOPUP` | 0.06 SOL | rent per market |
| `STRIKE_MAX_AUTHORITY_TOPUP` | 0.2 SOL | hard ceiling |

The daily seed counter is in-process; a restart resets it. Keep the keeper
wallet's USDC balance itself at or below the daily cap you can afford.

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