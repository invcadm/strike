# Proof index

Every settled market, with the on-chain evidence. Refresh with `node scripts/devnet-status.cjs`.

## Format

| Field | Meaning |
|---|---|
| Strike market | `StrikeMarket` PDA (`["strike", pm_market]`) |
| pm-AMM market | pm-AMM `Market` PDA; its `authority` must be the Strike PDA |
| Window | `obs_start_ts` → `+ bucket_count × bucket_secs` |
| Filled | buckets with a recorded observation vs `min_filled` |
| Median | lower median of filled bucket prices, at `strike_expo` |
| Verdict | rule outcome; pm-AMM `winning_side` must equal it |

## Settled markets

_(none yet — first fast series settles 2026-12-02 10:41 UTC; daily series starts 20:00 UTC)_

## In flight

| Market | Window | Status |
|---|---|---|
| `SOL<72.18` — `FLp4aD9L2XQkzycs46FhcQ8kEhiDNKKtYbbC6i77mDZi` | 2026-12-02 10:10 → 10:40 UTC | observing |
| `SOL<72.25` — `AUG4K3FbYQYuX9Wn2gEP3J7qFsDCirZqmbqd2BdTRG3j` | 2026-12-02 10:10 → 10:40 UTC | observing |

## How to verify by hand

```bash
# the verdict Strike computed, and the pm-AMM resolution it caused
node scripts/devnet-status.cjs --links

# any bucket can be re-derived from Pyth: the observation stores price + publish_time
# feed: SOL/USD  ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d
solana account <StrikeMarket> --url devnet
```

Anyone can also call `record_observation` with an earlier, fully verified Pyth update for a
bucket and replace a later one; the program only accepts strictly earlier `publish_time`s.