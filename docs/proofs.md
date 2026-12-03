# Proof index

Every settled market, with the on-chain evidence. Refresh with `node scripts/devnet-status.cjs`; audit all settlements with `node scripts/verify-settlement.cjs`.

## Format

| Field | Meaning |
|---|---|
| Strike market | `StrikeMarket` PDA (`["strike", pm_market]`) |
| pm-AMM market | pm-AMM `Market` PDA; its `authority` must be the Strike PDA |
| Window | `obs_start_ts` → `+ bucket_count × bucket_secs` |
| Filled | buckets with a recorded observation vs `min_filled` |
| Median | lower median of filled bucket prices, at `strike_expo` |
| Verdict | rule outcome; pm-AMM `winning_side` must equal it |

## Settled (audit: 3 passed, 0 failed)

| Market | Window | Buckets | Median | Verdict | pm-AMM | Settled by |
|---|---|---|---|---|---|---|
| SOL<72.25 | 10:10–10:40 | 15/15 | $72.2922 | **NO** | resolved NO | keeper (`ft14huGA…`) |
| SOL<72.18 | 10:10–10:40 | 15/15 | $72.2922 | **NO** | resolved NO | keeper (`57cKX7EY…`) |
| SOL<72.30 | 13:46–14:16 | 15/15 | $72.3628 | **NO** | resolved NO | **hosted keeper, unattended** (`4nSPwoYd…`) |
| SOL<70.50 | 20:00–20:30 | 15/15 | $72.5968 | **NO** | resolved NO | **hosted keeper, unattended** (`2UtayUVD…`) |

The last two are the important ones: the Railway keeper recorded 15 buckets and called `settle()` with no human in the loop — the daily market at 20:31:16 UTC, 31 minutes after its window opened. Its logs show the `observe` transactions then the `settle` transaction.

- Proof page: `https://hackathon-production-c05175ae.up.railway.app/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk`
- StrikeMarket addresses: `AUG4K3Fb…`, `FLp4aD9L…`, `B3CKJmmp…`

## Real trade through the UI

2026-12-02, burner wallet, 10 mUSDC premium on SOL<70.50:

- tx: `5iFRRTNx3ie4CtjcHZ327aDawRRdMRsAkSrgLfAyYqNCkzXSoa`…
- quote: 88.75 YES at 0.1127 mUSDC/token, 2% fee included, implied 9.7% → 12.5%
- balance after: 990.00 mUSDC

## Unattended runs

| Run | Date | Mode | Result |
|---|---|---|---|
| 1 | 2026-12-02 10:10–10:40 UTC | fast series, workstation keeper, settle run by hand | settled NO (2 markets), verified |
| 2 | 2026-12-02 13:46–14:16 UTC | fast series, **hosted keeper, zero manual steps** | settled NO, verified |
| 3 | 2026-12-02 20:00–20:30 UTC | **daily series, hosted keeper, zero manual steps** | settled NO, verified |

**Blocked:** new series from 2026-12-03 onward. The keeper wallet holds 0.009 SOL and one series costs ~0.23 SOL (rent + fees); it logs `createSeries: skipping SOL, need ~0.230 SOL, have 0.009`. No faucet works headlessly any more (see `docs/devnet.md`).

## Live daily series

| Market | Trading ends | Window | pm-AMM market |
|---|---|---|---|
| SOL<70.50 | 2026-12-02 20:00 UTC | 20:00–20:30 (15 × 120s) | `ApN7Jj7LnTmnbW1MUGuLS1znujr1hMn7nrBAaPUJUJnU` |

Seeded 800 mUSDC (mUSDC-constrained; see the funding note in `docs/spikes.md`).

## How to verify by hand

```bash
node scripts/verify-settlement.cjs     # recompute median + verdict, compare with pm-AMM
node scripts/devnet-status.cjs --links # every market, both PDAs
```

Anyone can also call `record_observation` with an earlier, fully verified Pyth update for a
bucket and replace a later one; the program only accepts strictly earlier `publish_time`s.