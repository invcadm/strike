# Day 1 spikes (2026-12-01)

Status legend: ✅ answered · ⏳ blocked/in progress · ❌ assumption false

| ID | Status | Result |
|---|---|---|
| A1 | ✅ | **Plan A works.** Strike's `["authority"]` PDA creates pm-AMM markets via CPI, becomes `market.authority`, and resolves them via CPI. Proven in LiteSVM against the devnet pm-AMM + Metaplex binaries (`tests/strike.test.ts`, 20/20). |
| A2 | ✅ | `create_strike_market` uses **~150.7k CU** (Strike → pm-AMM → Metaplex → System). `settle` with resolve CPI uses ~22.4k CU. Both fit easily. |
| A3 | ✅ (changed) | **Hermes now needs an API key.** Devnet push feeds work without one. Design changed, see below. |
| A4 | ✅ | Need ~20k mUSDC per strike for a fair $500 fill. Depth decays as √(time left). |
| A5 | ⏳ | Not started (stretch). |
| A6 | ⏳ | Needs a human: outreach messages. |

## A3: Pyth on devnet

### What changed since the plan was written

- Pyth Core was upgraded on **Aug 26 2026**. Pythnet is shut down. Updates are signed by 5 Pyth Pro routers (3/5 quorum), still ECDSA, same contract ABI, same addresses.
- `https://hermes.pyth.network/v2/updates/price/*` returns **401 Unauthorized** (both `latest` and `/{publish_time}`). Hermes moved to `https://pyth.dourolabs.app/hermes` with `Authorization: Bearer <key>`. Keys are free from a Pyth Terminal account (app.pyth.com). `/v2/price_feeds` metadata still works without a key.
- New "Pyth Core Compatible" programs exist alongside the originals:

| | Pyth Core | Pyth Core Compatible |
|---|---|---|
| Receiver | `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ` | `rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp` |
| Push oracle | `pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT` | `pyt2F414BA6dPttK6RddPZUdHfapoBN24GL5wbrPCou` |

- Rust: `pyth-solana-receiver-sdk` 2.0.0 targets Anchor 1.0. Strike parses `PriceUpdateV2` by hand anyway (`programs/strike/src/pyth.rs`), accepting accounts owned by either receiver.

### Devnet push feeds (`scripts/spikes/a3-feeds.cjs`, `a3-cadence.cjs`)

Shard-0 feed accounts, devnet, 2026-12-01 ~14:30 UTC:

| Program | Feed | Account | State |
|---|---|---|---|
| Compat | SOL/USD | `7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE` | live, Full, ~$73.04 |
| Compat | ETH/USD | `7odryi4WfoMFHtv2eubdMgP1pqQMmdiXSK1N2tqZ2nRH` | live, Full |
| Compat | BTC/USD | `APgzQGGdv2qCgBkX6aHVkrGePtBVDDg68GiqaM7rmtf5` | live, Full |
| Core | SOL/USD | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE` | live, Full |
| Core | ETH/USD | `42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC` | stale (14 days) |
| Core | BTC/USD | `4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo` | stale (4 days) |

Cadence over 600s (compat): 8 updates per feed, gaps `[76,77,76,77,77,78,76]`s. All three feeds update together. No deviation-triggered updates were seen in that window. Confidence ≈ 0.03–0.09% of price.

### Decision

- **Primary observation source: the devnet push-feed accounts.** The keeper calls `record_observation(bucket)` and passes the feed account while its `publish_time` sits inside the bucket. No API key and no posting cost.
- **Bucket defaults change: 120s × 15 buckets (30 min window), `min_filled` = 12.** With ~77s heartbeats, every 120s bucket gets 1–2 updates. With 60s buckets only ~23 of 30 would fill.
- The "earliest update in the bucket wins" rule still holds. With a Pyth API key, anyone (keeper included) can post an earlier, fully verified update from Hermes into a bucket and replace a later one. That is also how buckets get filled if the push feed stalls.
- Fast series for demos and tests: 120s × 5 buckets, `min_filled` = 4.
- **Open (A3 proper):** posting an *historical* Hermes update and reading it without an age check. This needs an API key. It is not on the critical path any more.

## A4: slippage (`scripts/spikes/a4-slippage.cjs`)

Model: the first deposit `W` sets `L_eff0 = W / max(cX, cY)` at seed price `p`. Then `L_eff(t) = L_eff0·√(rem/T0)`, so depth **shrinks with √(time left)**. Cost to buy 500 YES tokens (pays $500 if YES), 2% fee included, starting from a 24h market:

| seed | p | time left | fair | premium | over fair |
|---|---|---|---|---|---|
| 1,000 | 5% | 23h | 25.00 | 60.31 | +141% |
| 5,000 | 5% | 23h | 25.00 | 30.42 | +22% |
| 5,000 | 5% | 4h | 25.00 | 38.89 | +56% |
| **20,000** | **5%** | **23h** | **25.00** | **26.66** | **+6.6%** |
| 20,000 | 5% | 4h | 25.00 | 28.35 | +13% |
| 20,000 | 5% | 1h | 25.00 | 31.51 | +26% |
| 20,000 | 3% | 23h | 15.00 | 16.17 | +7.8% |
| 20,000 | 10% | 23h | 50.00 | 52.56 | +5.1% |

Full table: `node scripts/spikes/a4-slippage.cjs --md`.

**Quoting caveat (found while building the app):** every pm-AMM swap first runs `accrue`, which scales both stored reserves by `L_eff(now) / L_eff(last_accrual_ts)`. The SDK-doc recipe (stored reserves + `L_eff(now)`) skips that step and overstates output on pools that have not traded recently. In one simulated devnet buy it gave 31.98 YES where the chain gives 14.74. The app quotes with the rescale (`app/src/lib/quote.ts`, within 0.2% of `simulateTransaction`). The table above assumes a freshly accrued pool, so it is unaffected. The keeper's top-up sizing must use the rescaled reserves.

### Decision

- Seed **20,000 mUSDC per strike** for daily markets. 1,000 is unusable for $500 payouts. 5,000 is OK for about $100.
- Default hedge payout cap: **$250** when seeded at 5k, **$500** at 20k. The quote UI shows "over fair" so this is visible.
- Late-day hedges get worse fills. Mitigation (keeper, D4): top-up deposits during the day, sized to keep `L_eff` roughly flat. A deposit adds `amount / cMax` to `L_eff`.
- **Funding gap:** 2 strikes × 20k = 40k mUSDC/day for SOL alone. The faucet gives 1,000 per wallet per hour. Ask the pm-AMM organisers (@mathis_btc) for a bulk mUSDC drip. LP capital is partly recycled: expected terminal wealth is about W0/2 per market.

## A1/A2: PDA as pm-AMM authority (static analysis)

- `initialize_market` takes `authority: Signer` + `payer = authority` and also passes it as Metaplex payer. A PDA can do this when it is a **system-owned, zero-data account holding lamports** and signs via `invoke_signed`. Signer privilege carries into the nested Metaplex/System CPIs.
- Strike uses `SystemAccount` at seeds `["authority"]`. The keeper tops it up with a plain SOL transfer in the same transaction (about 0.05 SOL rent per market).
- `resolve_market` only checks `market.authority == signer`. The PDA signs.
- Swap fee: `creator_usdc` must be a token account with `owner == market.authority`. That is the authority PDA's ATA (`allowOwnerOffCurve`). `sweep_fees` moves it out.
- CPI depth: Strike(1) → pm-AMM(2) → Metaplex(3) → System(4). This is within the limit.
- **Verified in LiteSVM** (2026-12-01): full cycle create → seed 20k → two traders buy YES/NO (1% creator fee lands in the PDA's ATA) → 5 buckets → settle (median, CPI resolve) → winner claims 1 mUSDC per token → admin `sweep_fees`.
- Still to confirm on devnet: Anchor 1.2 `init` on an address that already holds lamports uses System `CreateAccountAllowPrefund` (ix 13). LiteSVM 0.8 rejects it. If devnet also lacks it, someone could block a market by pre-funding its predictable `StrikeMarket` PDA. Mitigation if needed: the keeper retries with a new salt, which gives a different market_id and PDA.

## Toolchain notes

- Anchor CLI/lang **1.2.2**, platform-tools **v1.57** (v1.51 can't build edition-2024 deps), `anchor build --arch v0` so the binary loads on any cluster and in LiteSVM.
- LiteSVM's Linux napi binding aborts with `std::bad_alloc` on Node 22 (litesvm#171). Use **Node 24** in WSL (`~/node24`, already on PATH via `scripts/wsl.sh`).

## Environment notes

- Windows host has no MSVC linker, so all Rust builds and tests run in WSL (Ubuntu). The Solana/Anchor toolchain install is in progress there.
- Public devnet RPC airdrop is closed (`410 The RPC faucet is closed`). Get devnet SOL from faucet.solana.com or the organisers. Program deploy needs about 3–5 SOL.
- Keeper wallet (devnet only): `F9kanpnEoV7yBvqnWyPPoPDZ9SX8G6N5EVqm8vjuTqpe`. Holds 1,000 mUSDC, 0 SOL.
- Strike program ID: `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC` (keypair in `keys/`, gitignored).
