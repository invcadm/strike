# Strike

[![CI](https://github.com/invincibleadm-stack/strike/actions/workflows/ci.yml/badge.svg)](https://github.com/invincibleadm-stack/strike/actions/workflows/ci.yml)

**An open-source Pyth settlement engine for pm-AMM, with daily SOL/ETH/BTC price markets on top.**

Prediction markets live or die on resolution. pm-AMM (Paradigm's dynamic AMM on Solana) ships with an admin-only `resolve_market` — the market creator decides the outcome. Strike replaces that with a program: after trading closes, it collects Pyth prices into fixed time buckets, takes the median, and resolves the pm-AMM market by CPI. No human picks the winner.

That resolution engine also gives perp traders something useful: a daily "SOL closes below $X" market you can buy to hedge your liquidation level.

- **Live app (devnet):** https://hackathon-production-c05175ae.up.railway.app
- **Program:** `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC`
- **Demo video:** _link_
- **Technical walkthrough:** _link_

> Devnet only. Test money. Strike pays a fixed amount if a price condition holds at a stated time — it is **not insurance**, and it does not reimburse losses. It does not track intraday wicks.

## Try it (60 seconds, no wallet needed)

1. Open https://hackathon-production-c05175ae.up.railway.app and connect a Solana wallet (Phantom or Solflare). The deployed demo predates the mainnet wallet migration and used a funded in-browser burner; the current code in this repo uses `@solana/wallet-adapter`.
2. **Markets** → pick today's strike → buy 10 mUSDC of YES. That is a real pm-AMM swap; the fee goes to the Strike program's token account.
3. **Proof** on any settled market: every bucket, its Pyth price and publish time, the median, the verdict, and pm-AMM's own result side by side.
4. **Stats**: liquidity, open interest and creator fees read straight from chain accounts.

Verify a settlement yourself, without the app:

```bash
node scripts/verify-settlement.cjs   # recomputes every verdict from on-chain buckets
```

## The two users

**Perp trader.** "Your SOL long liquidates at $72. Pay $12 → get $500 if SOL's settlement median closes below $72 at 20:00 UTC." Buy YES on the strike just above the liquidation price.

**Prediction-market trader.** "Will SOL close below $72.25 today?" A normal binary market, with a settlement rule you can verify on-chain.

## How it works

```
                   create (CPI)                 seed (SDK)
  keeper ──────────────────────► pm-AMM market ◄────────── keeper
     │                          authority = Strike PDA
     │
     │  trading stops at end_ts (pm-AMM blocks swaps)
     ▼
  ┌──────────────────────────────────────────────────────────┐
  │ observation window: 15 buckets × 120 s (30 min)          │
  │  record_observation(bucket) ← Pyth push feed, Full verify │
  │  canonical rule: earliest publish_time in a bucket wins   │
  └──────────────────────────────────────────────────────────┘
     │
     ▼
  settle()  → lower median of filled prices → CPI resolve_market
            → winning_side written by pm-AMM, not by a person
```

**Why the window comes after trading closes:** pm-AMM stops swaps at `end_ts`, so nobody can trade while the outcome is partly visible.

**Why the median, not the last price:** one bad print cannot decide a market. Ties settle NO.

**Why "earliest update in the bucket" wins:** with a pull oracle the poster chooses which signed update to submit. A canonical rule removes that choice, and anyone can correct a cherry-picked post by submitting an earlier one. On devnet the keeper reads Pyth's sponsored push feeds directly, so this rule is mostly a safety net.

**Wallets.** The current code connects a real wallet via `@solana/wallet-adapter` (Phantom, Solflare, and any Wallet Standard wallet). Every transaction is signed in the wallet; the app never holds a private key. The earlier devnet demo used a burner keypair in `localStorage` plus a server SOL drip, both of which have been removed.

**Every settled market has a proof page** (`/proof/<pm-market>`) listing each bucket: price, publish time, whether it was filled, the median, the verdict, and pm-AMM's own `winning_side` for comparison.

## Repository layout

| Path | What |
|---|---|
| `programs/strike` | Anchor 1.2.2 program: `init_config`, `update_config`, `set_paused`, `set_admin`, `create_strike_market`, `record_observation`, `settle`, `fallback_settle`, `sweep_fees` |
| `packages/strike-sdk` | TypeScript: PDAs, ladder + seed pricing, instruction builders, Pyth `PriceUpdateV2` decoder, a mirror of the on-chain bucket/median rules |
| `keeper` | Node keeper: create series, seed liquidity, post observations, settle, monitor. Idempotent, state read from chain, `--dry-run` |
| `app` | Next.js app with burner wallets: hedge, markets, portfolio, proof, stats |
| `tests` | LiteSVM integration suite (21 cases) against the real pm-AMM + Metaplex binaries from devnet |
| `scripts` | spikes, devnet fixtures, deploy, status |

## Commands

```bash
pnpm install

# program
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build --arch v0   # Windows/WSL; Linux/macOS: anchor build
cargo test -p strike --lib                    # 9 unit tests
bash scripts/test-program.sh                  # 21 LiteSVM integration tests

# sdk / keeper / app
pnpm --filter @strike/sdk test
pnpm --filter @strike/keeper test
pnpm --filter @strike/app test

# keeper (needs target/idl/strike.json + keys/keeper.json)
pnpm --filter @strike/keeper build
node keeper/dist/index.js init --series daily
node keeper/dist/index.js run --series daily
node keeper/dist/index.js e2e --series fast    # full cycle on devnet

# deploy
bash scripts/deploy-devnet.sh
```

## Evidence

| What | Where |
|---|---|
| Settled markets (audit: 4 passed, 0 failed, two settled by the hosted keeper with no manual steps) | `docs/proofs.md` |
| Live proof page | `https://hackathon-production-c05175ae.up.railway.app/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk` |
| Real UI buy (10 mUSDC → 88.75 YES) | tx `5iFRRTNx3ie4CtjcHZ327aDawRRdMRsAkSrgLfAyYqNCkzXSoa` |
| Metrics snapshot | `docs/metrics.md` |
| Spike results (A1–A4) | `docs/spikes.md` |
| Devnet addresses and ops notes | `docs/devnet.md` |

Audit any settlement yourself:

```bash
node scripts/verify-settlement.cjs   # recompute median + verdict, compare with pm-AMM
node scripts/metrics.cjs             # markets, liquidity, fees, holders
```

## Test coverage

| Suite | Count | What it covers |
|---|---|---|
| Rust unit | 9 | bucket index math and boundaries, exponent normalization, confidence filter, lower median (odd/even/extremes), verdict incl. ties |
| LiteSVM integration | 21 | create happy path + 9 rejections, observation happy path + 8 rejections, replacement rule, settle rejections, Below YES/NO, tie→NO, Above YES/tie, pm-AMM `winning_side` parity, claim payout, fee accrual + `sweep_fees`, fallback gating, config immutability, double-settle, wrong program id, app decoder vs on-chain bytes |
| SDK | 14 | pricing, fixed-point conversion, market ids, names, PDA parity with devnet, Pyth decoder |
| Keeper | 10 | expiry scheduling, ladder determinism, observation planner, settle planner, retry policy |
| App | 13 | `StrikeMarket` decoder, pm-AMM quote model (accrual-aware) |

## What's real, what isn't

**Real**
- The Strike program is deployed on devnet and has created live pm-AMM markets whose `market.authority` is the Strike PDA.
- Settlement is a program CPI: `settle()` computes the median from on-chain bucket data and calls pm-AMM `resolve_market`. Nobody types in an outcome.
- Observations come from Pyth's sponsored devnet push feeds, fully verified, decoded on-chain (`PriceUpdateV2`), with feed id, verification level, bucket membership and confidence all checked.
- The keeper, SDK, tests and app in this repo are the ones running the demo.
- The app connects real wallets (wallet-adapter); the earlier demo also funded a fresh burner wallet end to end.
- Compute: creating a market ≈ 163k CU, settling ≈ 37k CU (measured in the integration suite).

**Not real / not done**
- **Devnet only.** No mainnet deployment, no real money, no legal review.
- **Liquidity is house money.** The keeper seeds each strike, sized for the demo. pm-AMM LPs expect terminal wealth ≈ W₀/2; this is a marketing cost, not a business.
- **Fallback resolution exists.** If fewer than `min_filled` buckets are filled, an admin can `fallback_settle(side)` after `fallback_delay_secs` (1 day). It is gated, emits an event, and the UI marks those markets as fallback-settled. A production system should replace it with a dispute window.
- **The Pyth API-key path is unused.** Since the Aug 2026 Pyth upgrade, Hermes update endpoints require a key; Strike reads sponsored push feeds instead, so it cannot backfill a missed bucket from history by itself. `record_observation` is permissionless, so anyone with a key can.
- **Jupiter Perps position read is not built.** The hedge form takes manual position inputs.
- **No independent audit.** pm-AMM itself has a single upgrade authority and no audit either; that risk is inherited.
- **The mainnet path is code-complete, not launched.** Wallet, cluster config, limits and docs are in place; the program still needs a mainnet deploy, key separation and legal review (`docs/mainnet.md`).

## Credits

Built during the Solana "Perps and Prediction Markets" hackathon.

- [pm-AMM](https://github.com/sparkfun-labs/pm-amm) — the market engine (MIT). Strike is an independent settlement adapter, not a fork.
- [Pyth Network](https://pyth.network) — price feeds and the `PriceUpdateV2` receiver.
- pm-AMM's burner-wallet kit — adapted for the app.

MIT licensed.