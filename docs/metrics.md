# Metrics snapshot

Source: `node scripts/metrics.cjs` (on-chain state, no indexer). Snapshot **2026-12-04 05:05 UTC**, devnet, test USDC.

| Metric | Value |
|---|---|
| Markets created | 6 |
| Markets settled | 4 (all by the keeper, zero fallback, 2 fully unattended) |
| Markets open | 2 (today's daily series, seeded) |
| Fallback settlements | 0 |
| Seed liquidity locked | 1,059.80 mUSDC |
| YES token supply outstanding | 88.76 |
| Creator fees accrued (Strike PDA) | 0.10 mUSDC |
| Token accounts currently holding YES | 1 |

| Market | Status | Buckets | Vault (mUSDC) | YES holders |
|---|---|---|---|---|
| SOL<66.00 (daily, live) | open | 0/15 | 25.00 | 0 |
| SOL<65.50 (daily, live) | open | 0/15 | 25.00 | 0 |
| SOL<70.50 (daily) | settled NO | 15/15 | 809.80 | 1 |
| SOL<72.30 (fast) | settled NO | 15/15 | 100.00 | 0 |
| SOL<72.25 (fast) | settled NO | 15/15 | 100.00 | 0 |
| SOL<72.18 (fast) | settled NO | 15/15 | 100.00 | 0 |

## Reading these honestly

- **"Unique wallets that traded" is not derivable from state alone.** Claims burn the winning tokens and close token accounts, so historical traders disappear. The table shows *current* holders. A production metrics job needs an indexer over swap transactions on markets whose `authority` is the Strike PDA; that is scoped but not built.
- **Fees** are exactly 1% of the USDC leg of each swap (pm-AMM pays 2% and splits it 50/50 with `market.authority`, which is the Strike PDA). 0.10 mUSDC = 1% of the 10 mUSDC buy.
- **Liquidity** is the keeper's house money, not external LPs. Expected terminal value for pm-AMM LPs is ≈ W₀/2; treated as a marketing cost.
- Volume so far is one 10 mUSDC demo buy plus the keeper seeds. All test money.
- **No real money.** Mainnet is not launched: no funding, audit or legal review for this project.

## Commands

```bash
node scripts/metrics.cjs          # JSON summary + per-market table
node scripts/metrics.cjs --md     # markdown tables for the README/submission
node scripts/verify-settlement.cjs
```