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

## Settled (audit: 2 passed, 0 failed)

Fast series, 2026-12-02. Trading ended 10:10 UTC, window 10:10–10:40 (15 × 120s), settled 12:06 UTC.

| Market | Buckets | Median | Verdict | pm-AMM | StrikeMarket | settle tx |
|---|---|---|---|---|---|---|
| SOL<72.25 | 15/15 | $72.2922 | **NO** | resolved NO | `AUG4K3FbYQYuX9Wn2gEP3J7qFsDCirZqmbqd2BdTRG3j` | `ft14huGAzXDA69nA6LJrj87LvPP4R7kA7JUUe7Jb9cSf9cGReuo4KMCmMUB6e1QcScD2y6jQtCZibkRuZCBhw8Q` |
| SOL<72.18 | 15/15 | $72.2922 | **NO** | resolved NO | `FLp4aD9L2XQkzycs46FhcQ8kEhiDNKKtYbbC6i77mDZi` | `57cKX7EYJp5ThmtWt4LWKhNxexn1jSNX83TnJhaC9HAprDrtTAV3BDv8HcT6S9do4eFtekzT1R3gDhs7eT9aYRWr` |

Both settled by the keeper's `settle()` calling pm-AMM `resolve_market` by CPI. Link:

- Proof page: `https://hackathon-production-c05175ae.up.railway.app/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk`

> Why the settle timestamp (12:06) is later than the window end (10:40): the workstation keeper stopped at 10:38 and the scheduled settle never ran, so both markets sat fully observed but unsettled for ~85 minutes. All 15 buckets were already on-chain, so the verdict was unchanged. The keeper now runs on Railway and settles unattended.

## Real trade through the UI

2026-12-02, burner wallet, 10 mUSDC premium on SOL<70.50:

- tx: `5iFRRTNx3ie4CtjcHZ327aDawRRdMRsAkSrgLfAyYqNCkzXSoa`…
- quote: 88.75 YES at 0.1127 mUSDC/token, 2% fee included, implied 9.7% → 12.5%
- balance after: 990.00 mUSDC

## Unattended runs

| Run | Date | Mode | Result |
|---|---|---|---|
| 1 | 2026-12-02 10:10–10:40 UTC | fast series, keeper observing on a workstation | settled NO (2 markets), verified |
| 2 | 2026-12-02 20:00–20:30 UTC | daily series, keeper on Railway | pending |
| 3 | blocked 2026-12-02: needs ~0.07 devnet SOL (keeper 0.017) | `keeper e2e --series fast` | after the 00:05 UTC SOL drip |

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