# @strike/app

Next.js 15 app for Strike markets on pm-AMM. Non-custodial Phantom/Solflare/Wallet Standard signing; no burner keys or drip endpoint.

## Run

Set explicit, matching cluster and RPC values first:

```powershell
$env:NEXT_PUBLIC_SOLANA_CLUSTER="devnet"
$env:NEXT_PUBLIC_RPC_URL="https://api.devnet.solana.com"
$env:RPC_UPSTREAM_URL="https://api.devnet.solana.com"
pnpm install
pnpm --filter @strike/app dev
```

`STRIKE_CLUSTER` may replace `NEXT_PUBLIC_SOLANA_CLUSTER` for the server proxy. `RPC_UPSTREAM_URL` is server-only; never place a keyed URL in `NEXT_PUBLIC_*`. The browser uses same-origin `/api/rpc`. Proxy and browser both verify Solana genesis hash before transactions are enabled. `/api/rpc` health is at `GET /api/rpc`.

Proxy controls: method allowlist, Strike-only `getProgramAccounts`, 100-address multiple-account cap, 64 KiB request / 2 MiB response caps, 20s timeout, 32 concurrent upstream calls, 10s coalesced cache for Strike account scans, per-IP local limit and distributed limits. Set server-only `REDIS_URL` (Railway Redis) or `UPSTASH_REDIS_REST_URL` plus `UPSTASH_REDIS_REST_TOKEN`; without one, limits remain per process. Optional overrides: `RPC_RATE_LIMIT_PER_MINUTE`, `RPC_MAX_RESPONSE_BYTES`, `RPC_MAX_CONCURRENT`.

```powershell
pnpm --filter @strike/app build
pnpm --filter @strike/app start
pnpm --filter @strike/app typecheck
pnpm --filter @strike/app test
pnpm --filter @strike/app lint
```

For mainnet, use `mainnet-beta`, mainnet USDC and a private keyed `RPC_UPSTREAM_URL`. Docker build-time `NEXT_PUBLIC_*` values must match runtime cluster configuration.

## Pages

- `/`: live Pyth price and current markets.
- `/hedge`: SOL-long liquidation-level hedge quoting.
- `/markets`, `/markets/[id]`: market discovery, buy/sell, exact settlement rule.
- `/portfolio`: current positions, sell and winning-token claims.
- `/proof/[id]`: bucket/median/verdict consistency and pm-AMM resolution.
- `/stats`: current on-chain subset; not full volume/PnL accounting.

## Transaction safety

`src/lib/trade.ts` uses Web Locks for atomic cross-tab submissions, serializes each wallet client and locks trade controls while pending. Browsers without Web Locks are refused for trading. `src/lib/submitted.ts` preserves signature/blockhash expiry after ambiguous failures. `src/lib/pending.ts` stores that non-secret recovery record in `localStorage` across remounts/reloads and tabs. UI requires signature-status resolution or blockhash expiry before retrying; it never blindly resubmits an unconfirmed trade.

## Code map

- `src/lib/config.ts`: explicit cluster, collateral and public RPC configuration.
- `src/app/api/rpc/route.ts`: server-only upstream with genesis verification, body cap and per-process rate limit.
- `src/lib/strike.ts`: StrikeMarket decoder and account reads.
- `src/lib/quote.ts`: fee-aware pm-AMM quoting; final transaction remains authoritative.
- `src/components/providers.tsx`: shared wallet, market/price polling and browser genesis check.
- `src/lib/useStrikeWallet.ts`: wallet-adapter bridge; private keys never enter app storage.
