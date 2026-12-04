# Strike submission

**Live demo:** https://strike-finance.vercel.app

**Code:** https://github.com/invincibleadm-stack/strike

**Network:** Solana devnet. Test mUSDC only. No real money.

**Pitch video:** `video/out/strike-pitch.mp4` (1:02) · **Technical video:** `video/out/strike-technical.mp4` (1:37) — YouTube links to be pasted after upload; metadata is in `video/youtube.md`.

**Program:** `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC` (devnet)

## What to try

1. Open `/markets`.
2. Connect Phantom or Solflare on devnet.
3. Get free devnet SOL at https://faucet.solana.com for transaction fees.
4. Wallet menu → **Get 1,000 test USDC**.
5. Buy YES or NO on a live market.
6. Open `/proof/<pm-market>` for a settled market and inspect every Pyth bucket, median, verdict and pm-AMM result.

The keeper creates the next daily series automatically after each 20:00 UTC close and seeds it, so `/markets` always has a live board. Four settled markets have been independently recomputed: **4/4 passed**, zero fallback settlements. `/stats` and each `/proof/<pm-market>` page are computed from chain, not from a database.

## What it is

pm-AMM normally lets the market creator choose the winning side. Strike makes a PDA the market authority, records verified Pyth updates into fixed two-minute buckets after trading closes, takes the lower median, and resolves pm-AMM by CPI. Ties settle NO.

On top of that engine:

- `/hedge` converts a perp liquidation level into a fixed-payout SOL price market.
- `/portfolio` handles sells and post-resolution claims.
- `/proof/[id]` exposes the full on-chain settlement evidence.
- `/stats` computes market and activity metrics from chain.

## Engineering

- Anchor 1.2.2 program with explicit settlement, confidence, timing and authority checks.
- TypeScript SDK shared by app and keeper.
- Keeper: creation, liquidity seeding, observation, settlement, monitoring, durable spend/deposit ledgers, authenticated historical backfill path.
- 126 tests: 9 Rust, 23 LiteSVM against real pm-AMM/Metaplex binaries, 16 SDK, 40 keeper, 34 app, 4 settlement verifier.
- Non-custodial wallet adapter. No server key custody. Hardened same-origin RPC proxy with method allowlist, caps, Redis rate limits and genesis verification.

## Honest limits

- Devnet only, test money.
- Liquidity is keeper house money, not external LPs.
- Admin `fallback_settle` exists for starved windows, delayed and marked in the UI.
- No independent audit or legal review.
- Mainnet is code-ready but intentionally not launched: the project has no funding for deployment, audit or legal review.
- Pyth historical backfill requires a Core-entitled key; current key is rate-limited.

## Long-form answers and demo script

- `docs/submission.md` — paste-ready hackathon copy
- `docs/demo-script.md` — two-minute recording script
- `docs/proofs.md` — settlement evidence
- `docs/metrics.md` — on-chain metrics
- `SECURITY.md` — accepted risks and launch gates
