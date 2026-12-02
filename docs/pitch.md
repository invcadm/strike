# Pitch video (≤3 min) — script

Timed for ~2:45. Screen recording of the live app + Solscan, voice over.

| Time | On screen | Say |
|---|---|---|
| 0:00–0:15 | The markets page, both live strikes | "Prediction markets have a trust problem: someone has to decide the outcome. On pm-AMM, that someone is the market creator. Strike removes them." |
| 0:15–0:40 | `/hedge`, fill the form with liq price 68, payout 500 | "Say you're long SOL with a liquidation price of 68 dollars. Strike quotes you a hedge: pay twelve dollars, and if SOL's settlement median closes below this strike, you get five hundred." |
| 0:40–1:00 | Buy flow, quote block, "Max loss = premium" | "Max loss is the premium. The rule is written on the button: 15 buckets of 120 seconds after trading closes, median of Pyth prices, ties settle NO." |
| 1:00–1:30 | `/proof/<market>` — bucket table, median, verdict, pm-AMM winning_side | "This is the trust page. Every bucket, its price, its Pyth publish time. Here's the median, here's the verdict, and here's pm-AMM's own winning side — they match, because the Strike program *is* the market authority and it resolved the market by CPI." |
| 1:30–2:00 | Terminal: `solana program show`, then a create tx on Solscan | "The program creates the market through CPI, so `market.authority` is a program address, not a wallet. Nobody can resolve it early or by hand. `settle` is permissionless: anyone can call it once the window closes." |
| 2:00–2:20 | Stats page | "Unique wallets, volume, fees, settled markets. All devnet, test USDC." |
| 2:20–2:45 | Repo, README "What's real" section | "Open source under MIT. The README lists exactly what's real and what isn't: devnet only, house liquidity, a gated admin fallback for failed oracle windows, and no audit. Built on pm-AMM and Pyth." |

## Technical walkthrough (5–7 min) — outline

1. **Problem** — pm-AMM's `resolve_market` is authority-only. Quote the source line.
2. **Design choices** — window after trading closes (pm-AMM blocks swaps at `end_ts`); median not last price; earliest-in-bucket canonical rule; Full-verification only; confidence filter.
3. **Account layout** — `Config`, `StrikeMarket` (per-market window params copied at creation so config changes can't touch a live market), `["authority"]` PDA.
4. **The CPI** — hand-built instruction to pm-AMM (`initialize_market`, `resolve_market`) with the PDA signing; why the PDA must be system-owned and hold lamports; 163k CU create, 37k CU settle.
5. **Pyth integration** — `PriceUpdateV2` parsed by hand (no SDK version coupling), feed id + verification + `publish_time` bucket check, exponent normalization.
6. **Testing** — LiteSVM with real pm-AMM and Metaplex binaries dumped from devnet; 21 cases including tie→NO, replacement rule, double settle, and the app's decoder checked against real account bytes.
7. **Ops** — keeper jobs, idempotency (deterministic market ids), retry/fallback RPC, `sweep_fees`.
8. **Honest limits** — fallback resolver, house liquidity, no audit, devnet only.

## Capture checklist

- [ ] Both live markets visible on `/markets` (odds + countdown)
- [ ] A hedge quote with premium, payout, implied %
- [ ] A settled market with a filled proof table
- [ ] Solscan: Strike program account + one `settle` transaction
- [ ] `/stats`
- [ ] README "What's real, what isn't"