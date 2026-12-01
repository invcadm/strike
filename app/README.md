# @strike/app

Web app for Strike: daily SOL price markets on pm-AMM, settled from a median of Pyth prices.
Devnet only, test money, not insurance.

Next.js 15 (App Router) · React 19 · Tailwind CSS v4 · `@pm-amm/sdk` · `@strike/sdk` (consumed from source).

## Run

```powershell
pnpm install                          # at the repo root
pnpm --filter @strike/app dev         # http://localhost:3000
pnpm --filter @strike/app build
pnpm --filter @strike/app start
pnpm --filter @strike/app typecheck
pnpm --filter @strike/app exec vitest run
```

## Env vars (all optional)

| Var | Default | What |
|---|---|---|
| `NEXT_PUBLIC_RPC_URL` | `https://api.devnet.solana.com` | Solana devnet RPC. The app polls at most every 15s and pauses while the tab is hidden. |
| `NEXT_PUBLIC_GITHUB_URL` | placeholder | Footer link to the repo. |

## Wallet

Each visitor gets a burner keypair in `localStorage` (key `strike`), funded by the pm-AMM faucet with
1,000 mUSDC + 0.02 SOL (`src/lib/burner.ts`, `src/lib/useBurnerWallet.ts`, copied from the pm-AMM kit).
The wallet menu in the nav shows the address and balances, and can export the key or reset the wallet.

## Pages

| Route | What |
|---|---|
| `/` | Pitch, live SOL price (Pyth devnet push feed), today's open markets. |
| `/hedge` | Position form (size, collateral, liquidation price). Suggests the lowest open Below strike at or above the liquidation price, sizes the premium for a payout (default = collateral) and buys YES. |
| `/markets` | Open / settling markets with implied odds and time left; recently settled table. |
| `/markets/[id]` | One market (`id` = pm-AMM market address): buy/sell YES/NO with a fee-aware quote and slippage. |
| `/portfolio` | Burner's YES/NO balances per Strike market, live sell value, sell, claim after resolution. |
| `/proof/[id]` | Settlement proof: every bucket, filled count vs minimum, lower median, strike, verdict, pm-AMM resolution. Fallback settlements are flagged. |
| `/stats` | Counts computed from all StrikeMarket accounts. |

## Code map

- `src/lib/strike.ts`: hand-written `StrikeMarket` decoder (no IDL needed) + `getProgramAccounts` fetch.
- `src/lib/quote.ts`: pm-AMM quoting in raw 6-dp units, 2% fee on the USDC leg, binary search for the premium
  that buys a payout. **Quote model:** every swap accrues first, which scales both reserves by
  `L_eff(now) / L_eff(last_accrual_ts)`, so the live price is `Φ((y−x) / L_eff(last_accrual))`. The SDK docs'
  formula (stored reserves with `L_eff(now)`) overstates output on markets that have not traded recently
  (up to 2x on devnet). Unit tests pin buy and sell quotes to devnet `simulateTransaction` results (within 0.2%).
- `src/lib/trade.ts`: burner-signed swaps/claims, per-market 15s quote polling, `SlippageExceeded` handling.
- `src/lib/markets.ts`: joins StrikeMarket + pm-AMM market into a view model (phase, implied odds, rule text).
- `src/components/providers.tsx`: one shared burner wallet, market list poll and Pyth price poll.

All Solana calls run in effects (browser only); nothing touches the RPC during SSR.
With no StrikeMarket accounts on chain, pages show "No markets yet: the keeper creates the next series at 20:30 UTC".
