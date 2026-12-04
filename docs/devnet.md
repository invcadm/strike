# Devnet deployment

Live on Solana devnet, 2026-12-02. Test money only.

| | |
|---|---|
| Web app | https://strike-finance.vercel.app (Vercel, Next.js) — Railway keeps a parallel deployment |
| Strike program | `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC` |
| ProgramData | `4jwHHZXPMvRDaY6yqGxgKQEcJePQe2zazu8itGmTe1wj` (249,928 bytes, slim build) |
| Upgrade authority | `F9kanpnEoV7yBvqnWyPPoPDZ9SX8G6N5EVqm8vjuTqpe` (keeper/admin) |
| Config PDA | `["config"]` — bucket 120s × 15, min_filled 12, max_conf 50 bps, grace 60s, fallback 86400s |
| Collateral | devnet mUSDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` |
| pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Pyth feed (observation source) | compat push account shard 0: `7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE` (SOL/USD) |

`init_config` tx: `1YPV2RY7hkcVkqEQdDpJLzgg9J5otodFsaD65k5dbkmHbxb1ciKymAHaT8ePJSoUUoRrCMVBKhGSmyxx3atRYAS`

## Deploy notes (these cost real devnet SOL)

- Deploy holds a buffer **and** programdata at once: peak ≈ 2 × rent. For 249,928 bytes that is **~3.58 SOL peak, ~1.74 SOL net** after the buffer refunds.
- `anchor deploy` in Anchor 1.2.2 deploys the program **before** `anchor idl init`, which shells out to npm. When npm fails (WSL TLS), the program is already live and the command exits non-zero. Check with `solana program show` before retrying.
- The programdata account currently holds 0.644 SOL, below the 1.74 SOL rent-exempt minimum. Rent collection is disabled on Solana, so it persists, but top it up before mainnet thinking. Topping up = plain system transfer to the programdata address.
- `solana program deploy` (not `anchor deploy`) is what `scripts/deploy-devnet.sh` uses: no IDL upload, no npm, no Anchor toolchain dependency.

## Devnet SOL

Free devnet SOL is hard to get headlessly (2026-12-02):

- `api.devnet.solana.com` / rpcpool / many providers: `410 Gone` — RPC faucet closed.
- `faucet.solana.com`: requires GitHub sign-in (`400 GitHub authentication is required`).
- quicknode / solfaucet / triangleplatform: login required, 404, or suspended.
- `solana-devnet.g.alchemy.com/v2/demo`: **works**, 1 SOL per request, hard 429 after one per IP per day.
- pm-AMM faucet drips mUSDC only (`sol: 0`), so **burner wallets get no SOL for fees** — the app needs its own SOL drip from the keeper.

`scripts/grab-sol.cjs` pulls from the Alchemy demo endpoint; automation `strike-devnet-sol-drip` runs it daily at 00:05 UTC.

## Burner-wallet SOL drip

The pm-AMM faucet returns `sol: 0`, so burners cannot pay fees. `POST /api/drip` on the app sends SOL from a dedicated hot wallet.

| | |
|---|---|
| Drip wallet | `7qBc9LwtZ9ws3XJtbkQdw98hFzmMzUhuf9re3NdRpkMT` (key in `keys/drip.json`, gitignored; secret in Railway `SOL_DRIP_KEYPAIR`) |
| Amount | 0.01 SOL per wallet (`SOL_DRIP_AMOUNT_SOL`) |
| Guards | devnet-only RPC, skip if balance ≥ 0.008 SOL, require ≥ 1 mUSDC (proves the pm-AMM faucet ran), 12h per-wallet cooldown, 0.15 SOL/day cap (`SOL_DRIP_DAILY_CAP_SOL`) |
| Test | `node scripts/test-drip.cjs` — creates a burner, claims the faucet, drips, asserts the balance rose, asserts the second request is refused |

Verified end to end 2026-12-02: fresh browser burner received 1,000 mUSDC + 0.01 SOL and could sign.

## Market series

Fast series (10-minute markets), created 2026-12-02 09:58 UTC, trading ends 10:10 UTC, window 10:10–10:40 UTC:

| Strike | StrikeMarket PDA | pm-AMM market | create tx |
|---|---|---|---|
| SOL<72.25 | `AUG4K3FbYQYuX9Wn2gEP3J7qFsDCirZqmbqd2BdTRG3j` | `FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk` | `4Jjs4Zzu8us8X3cuStaCUjtYEr3TYcZXJ4uhFr8f7D8KNeNFxeQQoTJuU8Mmj4XhXCJmMuZizdBHqNBGAygTiuNG` |
| SOL<72.18 | `FLp4aD9L2XQkzycs46FhcQ8kEhiDNKKtYbbC6i77mDZi` | `3katvHvMiPUiG8YE9JHmbPKQqXbNAdYnZWxgcT4jQHCR` | `4pvzBmSbwqT9XLhBKcrtsmYGnTvUveFBMzU4Leag6pGB4pvaxEZT4YG7QPkXr5Mh89eH9gNe7dSH2ZQApPqBrueD` |

Seed liquidity 100 mUSDC each (fast-series demo size): `2F8apXvYJoRwXjQLY3cAyBSgjy4daHr9msYGnVjGPfcnUemengn1HjPr3rAeBJFGAPm26v5i7bZ5poyx8BTAnYSn`, `38fqhKBDJUWac6VeDyreZaRkd1mFMThFKHV1kWRtdMPRHEJ76KjkQfU4qP4X8caxQdEMYdRyGDFjYAPEMT9hdoJT`.

Daily series (20:00 UTC expiry, 15 buckets, min 12): created by the keeper for the next day, once per expiry. `createSeries` skips creation when any market already exists for the planned `tradingEndTs`, so a moving spot cannot mint a new market (and a new authority top-up) on every tick; it only fills in missing seed liquidity.

Refresh this file with `node scripts/devnet-status.cjs`.