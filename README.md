<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
    <img src="docs/assets/hero-light.svg" alt="Strike settlement flow: trade, observe, median, settle" width="100%">
  </picture>
</p>

<h1 align="center">Strike</h1>

<p align="center">
  <strong>Prediction markets that settle themselves.</strong><br>
  A Pyth settlement engine for <a href="https://github.com/sparkfun-labs/pm-amm">pm-AMM</a> on Solana.
</p>

<p align="center">
  <a href="https://github.com/invincibleadm-stack/strike/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/invincibleadm-stack/strike/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Devnet" src="https://img.shields.io/badge/network-devnet-2b2b2e?style=flat-square">
  <img alt="Oracle" src="https://img.shields.io/badge/oracle-Pyth-2b2b2e?style=flat-square">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-2b2b2e?style=flat-square">
</p>

> [!WARNING]
> **Devnet demo. Test money, not insurance.** The live submission app and keeper
> run on Solana devnet with open markets and real pm-AMM swaps. Mainnet tooling is
> code-complete but not launched; no legal/independent audit has been completed.
> See [`docs/mainnet.md`](docs/mainnet.md).

## Try it in 2 minutes

1. Open the live app: https://hackathon-production-c05175ae.up.railway.app
2. Connect Phantom or Solflare on **Devnet**.
3. Get free devnet SOL from https://faucet.solana.com if the wallet needs fees.
4. Open the wallet menu → **Get 1,000 test USDC**.
5. Open a live market, buy YES, then check `/portfolio`.
6. Open a settled proof page and compare the Pyth buckets, median, verdict and pm-AMM result.

No real money is involved. No private key is stored by the app.

## Why Strike

Prediction markets live or die on resolution. pm-AMM ships with an admin-only `resolve_market`: the market creator decides who won. That is one key away from a market settled by opinion.

Strike removes the key. After trading closes, a program records Pyth prices into fixed time buckets, takes the lower median, and resolves the pm-AMM market by CPI. The outcome is computed from on-chain data, and every market has a proof page you can recompute yourself.

It also gives perp traders something useful: a daily **"SOL closes below $X"** market you can buy to hedge a liquidation level.

## How it works

1. **Create.** The keeper creates a pm-AMM market whose `authority` is the Strike PDA, then seeds liquidity.
2. **Trade.** Users buy YES/NO at live pm-AMM odds. pm-AMM blocks swaps at `end_ts`.
3. **Observe.** For 30 minutes, anyone can post a fully verified Pyth `PriceUpdateV2` into one of **15 × 120s buckets**. Feed id, confidence, bucket membership and receiver owner are checked on-chain.
4. **Settle.** The **lower median** of the filled buckets decides YES/NO (ties → NO). `settle()` CPIs pm-AMM `resolve_market`; no human types an outcome.
5. **Prove.** `/proof/<pm-market>` lists every bucket, its price and publish time, the median, the verdict, and pm-AMM's own `winning_side` side by side.

| Choice | Why |
|---|---|
| Median, not last price | one bad print cannot decide a market |
| Window after trading closes | nobody can trade while the outcome is visible |
| Earliest update in a bucket wins | removes the poster's choice of which signed price to submit |
| Ties settle NO | no ambiguity |

## Deployment status

| | |
|---|---|
| Web app | [hackathon-production-c05175ae.up.railway.app](https://hackathon-production-c05175ae.up.railway.app) · devnet |
| Strike program | [`7QuZhW…SqQaC`](https://solscan.io/account/7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC?cluster=devnet) · devnet |
| Keeper | Devnet service online · 2 open markets · 4 settled proofs |
| Collateral | Devnet mUSDC · test money |
| Mainnet | Tooling ready; not launched pending audit, legal and funding |

The app is free to use: connect on devnet, claim test SOL from the Solana faucet,
then use **Get 1,000 test USDC** in the wallet menu. Two live markets currently
accept real pm-AMM swaps on devnet.

## Architecture

| Path | What it is |
|---|---|
| `programs/strike` | Anchor 1.2.2 program: config, create, observe, settle, fallback, fees |
| `packages/strike-sdk` | TypeScript: PDAs, ladder + seed pricing, instruction builders, Pyth `PriceUpdateV2` decoder, a mirror of the on-chain rules |
| `keeper` | Node worker: create series, seed liquidity, post observations, settle, monitor. Idempotent, reads state from chain, supports `--dry-run` |
| `app` | Next.js 15: hedge, markets, portfolio, proof, stats. Connects Phantom/Solflare via `@solana/wallet-adapter` |
| `tests` | LiteSVM integration suite against the real pm-AMM + Metaplex binaries from devnet |
| `scripts` | deploy, fixtures, settlement verifier, metrics, spikes |

## Quickstart

```bash
pnpm install

# program (Windows: run the Solana toolchain in WSL)
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build --arch v0
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh cargo test -p strike --lib

# sdk / keeper / app
pnpm --filter @strike/sdk test
pnpm --filter @strike/keeper test
pnpm --filter @strike/app test

# keeper (needs target/idl/strike.json + keys/keeper.json)
pnpm --filter @strike/keeper build
node keeper/dist/index.js init --series daily
node keeper/dist/index.js run --series daily

# verify a settlement without the app
node scripts/verify-settlement.cjs
```

**126 tests** — 9 Rust unit · 23 LiteSVM integration · 16 SDK · 40 keeper · 34 app · 4 settlement-verifier. CI runs the TypeScript suites, Rust unit tests, dependency audit and a secret scan. LiteSVM remains local-only.

## Security

- Settlement is a program CPI; the median and verdict are computed on-chain.
- Observations are fully verified Pyth updates; feed, confidence, bucket and receiver owner are checked on-chain.
- The app holds no keys — every transaction is signed in the user's wallet.
- CSP, HSTS, frame/nosniff/referrer headers; no server write endpoints.
- `pnpm audit --prod`: **1 high** (`bigint-buffer`, no upstream fix). Full audit: 2 high, the second only in spike tooling.

Read [`SECURITY.md`](SECURITY.md) and the [full audit](docs/security-audit-2026-12-03.md).

## Status

**Real.** The program is deployed on devnet and has created live pm-AMM markets whose `authority` is the Strike PDA. Settlement, observation and proof pages run against those markets. Creating a market costs ≈ 163k CU; settling ≈ 37k CU.

**Not done.** No mainnet deploy, no real money, no legal review. Liquidity is house money. `fallback_settle` is an admin escape hatch for starved windows, gated by a delay and logged — a production system should replace it with a dispute window.

## Credits

Built during the Solana “Perps and Prediction Markets” hackathon.

- [pm-AMM](https://github.com/sparkfun-labs/pm-amm) — the market engine (MIT). Strike is an independent settlement adapter, not a fork.
- [Pyth Network](https://pyth.network) — price feeds and the `PriceUpdateV2` receiver.

MIT licensed.
