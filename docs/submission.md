# Submission copy

Paste-ready answers. Last updated 2026-12-04. Live submission build runs on devnet.

## Links

- **Live app:** https://strike-finance.vercel.app
- **Repo (MIT):** https://github.com/invincibleadm-stack/strike
- **Pitch video:** `video/out/strike-pitch.mp4` (1:02) — upload to YouTube, then paste the link here
- **Technical video:** `video/out/strike-technical.mp4` (1:37) — upload to YouTube, then paste the link here
- **Video pack:** [`video/youtube.md`](../video/youtube.md) — titles, descriptions, chapters, tags, visibility
- **Long description (formatted):** [`docs/project-description.md`](project-description.md) — the full write-up with diagrams, evidence tables and the honest-limits section
- **Demo video script:** `docs/demo-script.md` (record against live devnet app)
- **Pitch video:** record from the script; no paid assets required
- **Program (devnet):** `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC`
- **Live market:** https://strike-finance.vercel.app/markets/HfMFT4orccEqPphdiihWJjajbAGuMYMY8zoMXCjaKwjn
- **Proof page:** https://strike-finance.vercel.app/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk
- **Faucet:** wallet menu → **Get 1,000 test USDC**; devnet SOL from https://faucet.solana.com
- **Screenshots:** `docs/screenshots/` (home, markets, trade, proof, hedge, stats) — recaptured 2026-12-04 against the live devnet app
- **Settled markets:** `docs/proofs.md`
- **Metrics:** `docs/metrics.md`

## One-liner

Strike is an open-source Pyth settlement engine for pm-AMM, with daily SOL/ETH/BTC price markets on top. Perp traders use those markets to hedge their liquidation level.

## Short description (~300 chars)

pm-AMM markets are resolved by whoever created them. Strike replaces that with a program: it creates the market through CPI so the market authority is a program address, collects Pyth prices into fixed time buckets after trading closes, and resolves from the median. Then it puts a daily "SOL closes below $X" market on top, so a perp trader can hedge the price where they get liquidated.

## Long description

Plain-text version for form fields. The formatted long-form version with diagrams, the
settlement walkthrough and the evidence tables is [`project-description.md`](project-description.md).

**Problem.** A prediction market is only as good as its resolution. pm-AMM, the Paradigm AMM on Solana, ships with an admin-only `resolve_market`: the market creator types the winning side. For a market that pays real money on a price, that is the weakest link.

**Solution.** Strike is a settlement adapter, not a fork:

1. A keeper calls `create_strike_market`. Strike CPIs into pm-AMM `initialize_market`, signing as a PDA, so `market.authority` is a program — not a wallet.
2. Trading happens on pm-AMM as usual. Swaps stop at `end_ts`.
3. After `end_ts`, anyone can call `record_observation(bucket)` with a Pyth `PriceUpdateV2`. The program checks full verification, feed id, bucket membership and confidence, then stores price + `publish_time`. Canonical rule: the earliest update in a bucket wins, and a later one can be replaced by an earlier one.
4. Once the window closes and enough buckets are filled, anyone can call `settle()`. It takes the lower median of the filled buckets, applies the rule (YES if median < strike; ties settle NO) and CPIs into pm-AMM `resolve_market`. pm-AMM's `winning_side` is written by the program.

**Why the window comes after trading closes:** pm-AMM blocks swaps at `end_ts`, so nobody can trade while the outcome is partly visible.

**Why the median:** one bad print cannot decide a market.

**Product surface.** `/hedge` takes a position (asset, size, collateral, liquidation price) and suggests the strike at or above it, quoting premium, fee, average price, implied probability and max payout. `/markets` lists today's strikes with live pm-AMM odds. `/portfolio` shows positions, sells and claims. `/proof/[id]` is the trust page: every bucket with its price and Pyth publish time, the median, the verdict, and pm-AMM's own result side by side.

**Built on.** pm-AMM (market engine, MIT), Pyth (price feeds, `PriceUpdateV2`), and pm-AMM's burner-wallet kit. Strike adds the settlement program, the keeper, the SDK, the app, 23 integration tests against the real pm-AMM and Metaplex binaries via LiteSVM, and an audit script that recomputes every verdict from on-chain data.

**What's real / what isn't.** Devnet only, test USDC, no real money. Eight markets exist: four are settled by the keeper and independently verified by a script that recomputes every verdict from on-chain bucket data; four are open with live pm-AMM odds and 25 mUSDC house liquidity each. The keeper runs on a free-tier devnet wallet, creates the next daily series after each close, observes and settles automatically. Liquidity is house money, not external LPs. A gated admin `fallback_settle` exists for windows that fail to collect enough observations (delay, event, UI marker). No independent audit; pm-AMM has its own upgrade authority. The hedge form takes manual position input; it does not read Jupiter Perps yet. Mainnet is intentionally not launched because the project has no funding, audit or legal review.

## Bounty note (pm-AMM / PREDICT)

Strike is an independent resolver for pm-AMM. We treat `resolve_market` as the missing piece and integrate it rather than replace the engine: the program is `market.authority` and calls `initialize_market` / `resolve_market` by CPI. The resolver is small and generic (configurable feed allow-list, bucket size/count, median) and we are open to upstreaming it as a Pyth settlement adapter — tracked as a stretch goal.

## Judging-criteria talking points

- **Working app anyone can use:** non-custodial Phantom/Solflare connection; one-click **Get 1,000 test USDC** button on devnet; live markets need no setup from reviewers beyond devnet SOL for fees.
- **Interesting use case:** hedging a perp liquidation level with a daily binary market, not another generic "will X happen" board.
- **Real integration:** the market authority is a program; resolution is a CPI, verifiable on the proof page and by `scripts/verify-settlement.cjs`.
- **Engineering depth:** 23 LiteSVM cases against devnet binaries, 9 Rust unit tests, exponential-backoff keeper, `--dry-run`, audit script, metrics script.
- **Honesty:** README documents exactly what is not real; the UI labels devnet/test money everywhere and never calls this insurance.