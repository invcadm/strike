<div align="center">

# STRIKE

### A price market that settles itself.

**Pyth settlement for pm-AMM on Solana.** A program owns the market, computes the outcome
from on-chain prices, and publishes every input.

<br />

![network](https://img.shields.io/badge/network-devnet-0a0a0b?style=flat-square)
![settlement](https://img.shields.io/badge/settlement-Pyth%20median-0a0a0b?style=flat-square)
![engine](https://img.shields.io/badge/engine-pm--AMM-0a0a0b?style=flat-square)
![tests](https://img.shields.io/badge/tests-126%20passing-0f7a4a?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-0a0a0b?style=flat-square)

[Live app](https://strike-finance.vercel.app) ·
[Source](https://github.com/invincibleadm-stack/strike) ·
[Proof page](https://strike-finance.vercel.app/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk) ·
[Demo script](demo-script.md)

</div>

---

## Contents

1. [The problem](#1-the-problem)
2. [What Strike is](#2-what-strike-is)
3. [How settlement works](#3-how-settlement-works)
4. [A market, concretely](#4-a-market-concretely)
5. [Product surface](#5-product-surface)
6. [Architecture](#6-architecture)
7. [Security model](#7-security-model)
8. [Verification](#8-verification)
9. [Testing and CI](#9-testing-and-ci)
10. [What is real, what is not](#10-what-is-real-what-is-not)
11. [Run it](#11-run-it)
12. [Links](#12-links)

---

## 1. The problem

A prediction market is only as good as its resolution.

pm-AMM — the Paradigm AMM on Solana — ships with an admin-only `resolve_market`. The
account that created the market types in the winning side. For a market that pays real money
on a price, that is the weakest link in the whole product: every trader is trusting one key.

Two consequences follow:

| Consequence | What it means for a trader |
|---|---|
| **Resolution is a judgment call** | The outcome is whatever the admin says, whenever they say it. |
| **Proof is impossible** | If the rule, the inputs and the result are not published together, a correct resolution and a convenient one look identical. |

Strike removes the key from that position. Not by forking pm-AMM — by becoming the market
authority and resolving through the program.

---

## 2. What Strike is

> **Strike is an open-source settlement engine for pm-AMM, with daily SOL / ETH / BTC price
> markets on top. A perp trader uses those markets to hedge the price where they get
> liquidated.**

Three things, in order of importance:

1. **A settlement adapter.** Strike CPIs into pm-AMM to create the market, so
   `market.authority` is a program address (a PDA), not a wallet. It later CPIs into
   `resolve_market` with a verdict it computed itself.
2. **A deterministic rule.** After trading closes, fully verified Pyth updates are recorded
   into fixed time buckets. The **lower median** of the filled buckets is compared to the
   strike. Ties settle NO. No signature picks a side.
3. **A product on top.** Daily price markets with live odds, a hedge tool that turns a
   liquidation price into a strike, a portfolio, and a proof page per market.

The engine is generic — configurable feed allow-list, bucket size, bucket count, confidence
cap and minimum fill — and could resolve any pm-AMM market, not only the ones Strike creates.

---

## 3. How settlement works

```mermaid
sequenceDiagram
    autonumber
    participant K as Keeper
    participant S as Strike program
    participant P as pm-AMM
    participant O as Pyth feeds
    participant A as Anyone

    K->>S: create_strike_market(feed, strike, direction, end_ts)
    S->>P: CPI initialize_market, signing as PDA
    Note over P: market.authority is the Strike PDA
    Note over P: trading runs until end_ts
    P-->>P: swaps blocked at end_ts

    A->>S: record_observation(bucket, pyth_update)
    S->>O: verify full update, feed id, confidence
    S-->>S: store price and publish_time, earliest wins

    A->>S: settle()
    S-->>S: lower median of filled buckets
    S->>P: CPI resolve_market(winning_side)
    Note over P: pm-AMM writes the result
```

### The four steps

| # | Step | Who can call it | The rule |
|---|---|---|---|
| 01 | **Create** | keeper | Strike CPIs `initialize_market` and becomes `market.authority`. Settlement parameters are copied from config at creation and immutable afterwards. |
| 02 | **Trade** | anyone | Normal pm-AMM swaps. The pool blocks swaps at `end_ts`, so nobody trades while the outcome is partly visible. |
| 03 | **Observe** | anyone | For 30 minutes, the earliest **fully verified** Pyth update in each 2-minute bucket is kept. A later update can be replaced only by one with an earlier publish time. |
| 04 | **Settle** | anyone | Once ≥ 12 of 15 buckets are filled and the grace period has passed, the lower median decides. Ties settle NO. The program resolves pm-AMM by CPI. |

### Why these choices

| Decision | Reason |
|---|---|
| **Window after the close** | pm-AMM stops swaps at `end_ts`. Recording prices after that means no one can trade against a partially visible outcome. |
| **Median, not a tick** | One bad print, one thin minute, one wick cannot decide a market. |
| **Earliest-in-bucket** | Makes the rule deterministic: for any bucket there is exactly one canonical update, and it is the one anyone could have seen first. |
| **Lower median** | Removes the ambiguity of an even count without adding an off-chain convention. |
| **Ties settle NO** | Stated up front, applied by code, visible on the proof page. |

---

## 4. A market, concretely

A settled devnet market, recomputed from its own buckets:

```
SOL closes below $70.50          2026-12-02 20:00 UTC
15 / 15 buckets filled           minimum 12
median   $72.5968                strike $70.50
verdict  NO                      median is above the strike
pm-AMM   resolved NO             written by the Strike program
```

All four settled markets, as recomputed by `scripts/verify-settlement.cjs`:

| Strike | Buckets | Median | Result |
|---|---:|:---:|:---:|
| `< 70.50` | 15/15 | $72.5968 | **NO** |
| `< 72.25` | 15/15 | $72.2922 | **NO** |
| `< 72.30` | 15/15 | $72.3628 | **NO** |
| `< 72.18` | 15/15 | $72.2922 | **NO** |

`4 passed, 0 failed`. Zero fallback settlements — every one of them went through the median.

The proof page publishes the same data the program used, bucket by bucket: price, Pyth
publish time, offset from the bucket start, whether it was the median, and the verdict that
followed.

---

## 5. Product surface

| Route | What it does |
|---|---|
| `/` | The thesis, the live SOL price, today's open strikes, and the rule in four lines of Rust. |
| `/hedge` | Enter size, collateral and liquidation price. Strike picks the closest strike at or above it and quotes premium, fee, average price, implied probability, max payout and max loss. |
| `/markets` | Every open and settled market, with live pm-AMM odds refreshed every 15 seconds. |
| `/portfolio` | Tokens held by the connected wallet, sell-back quotes, and post-resolution claims. |
| `/proof/[id]` | **The trust page.** Every bucket, the median, the verdict, pm-AMM's own result, and a recomputation you can check. |
| `/stats` | Market counts, bucket-fill quality, liquidity and creator fees, computed in the browser from chain. |

**Non-custodial throughout.** The app builds the transaction, the wallet signs it, and the app
holds no key. On devnet there is a one-click **Get 1,000 test USDC** button so a reviewer can
trade within a minute of landing.

---

## 6. Architecture

```mermaid
flowchart LR
    subgraph Client
        W["Wallet · Phantom / Solflare"]
        UI["Next.js app"]
    end
    subgraph Server
        RPC["/api/rpc · allowlist · genesis check · limits"]
        K["Keeper · create · seed · observe · settle"]
    end
    subgraph Solana
        SP["Strike program"]
        PM["pm-AMM"]
        PY["Pyth push feeds"]
    end

    UI -->|same-origin| RPC
    RPC -->|JSON-RPC| Solana
    W -->|signs| UI
    K --> SP
    SP -->|CPI| PM
    K -->|record_observation| SP
    SP -->|verify| PY
```

| Package | Role |
|---|---|
| `programs/strike` | Anchor 1.2.2 program. Pure logic in `logic.rs`, Pyth parsing in `pyth.rs`, hand-built pm-AMM CPIs in `pm_amm.rs`. |
| `packages/strike-sdk` | TypeScript constants, PDAs, ladder pricing, a mirror of the on-chain logic, and the `PriceUpdateV2` decoder. Shared by app, keeper and tests. |
| `keeper` | Creates the daily series, seeds liquidity, records observations, settles, and monitors. Durable pending-seed and spend ledgers so a restart cannot double-spend. |
| `tests` | LiteSVM integration suite against real pm-AMM and Metaplex binaries. |
| `app` | Next.js 15 front end and the same-origin RPC proxy. |

---

## 7. Security model

| Area | Position |
|---|---|
| **Key custody** | None. The app never holds a private key and never asks for a seed phrase. Every trade is built by the app and signed by the user's wallet. |
| **Settlement authority** | A PDA. `create_strike_market` installs it as the pm-AMM market authority, so only the program can resolve. |
| **Config immutability** | Bucket size, count, minimum fill, confidence cap, grace and fallback delay are fixed at `init` and copied into each market at creation. Changing them needs a program upgrade. |
| **Admin surface** | `fallback_settle` is admin-gated and only reachable when the window filled **fewer** than the minimum **and** the fallback delay elapsed. It cannot preempt a valid window, it emits an event, and the UI marks the market. |
| **RPC proxy** | Method allowlist, 64 KB request cap, 2 MB response cap, concurrency cap, per-IP and optional distributed rate limit, genesis verification before any forward, cross-origin denial. |
| **Containers** | App runs as a non-root user; the keeper fixes volume ownership then drops privileges; ledger files are written `0600`. |
| **Dependencies** | `pnpm audit --prod` reports one high advisory (`bigint-buffer`) with no upstream fix, documented as an accepted risk with its reachability argument. |

The one trust assumption left is the admin fallback. A production deployment should replace it
with a dispute window. That is stated in `SECURITY.md` rather than hidden.

---

## 8. Verification

Anyone can recompute a settlement without trusting the app:

```bash
node scripts/verify-settlement.cjs
```

```
cluster: devnet, markets: 8, settled: 4
PASS <70.5000  buckets 15/15  median 72.5968  side NO
PASS <72.2500  buckets 15/15  median 72.2922  side NO
PASS <72.3000  buckets 15/15  median 72.3628  side NO
PASS <72.1800  buckets 15/15  median 72.2922  side NO
4 passed, 0 failed
```

The script reads the on-chain `StrikeMarket` accounts, recomputes the lower median from the
stored buckets, applies the rule, and compares the result with both the program's verdict and
pm-AMM's own `winning_side`.

---

## 9. Testing and CI

| Suite | Count | What it covers |
|---|---:|---|
| Rust unit | 9 | Median, bucket membership, direction, confidence and exponent edges. |
| LiteSVM integration | 23 | Real pm-AMM and Metaplex binaries: create → trade → observe → settle → claim. |
| SDK | 16 | Ladder pricing, PDAs, `PriceUpdateV2` decoding, logic mirror. |
| Keeper | 40 | Planners, spend ledger, submission recovery, cluster guards, one-series-per-expiry creation. |
| App | 34 | Quote math, formatting, market views, pending-transaction handling. |
| Settlement verifier | 4 | Every settled market, recomputed from chain. |
| **Total** | **126** | |

GitHub Actions runs the TypeScript suites, Rust unit tests, a production build, `pnpm audit`
(critical fails the build) and a Gitleaks secret scan on every push.

---

## 10. What is real, what is not

| | |
|---|---|
| **Network** | Devnet. Test USDC. No real money, and the UI says so on every page. |
| **Markets** | 8 created: 4 open with live pm-AMM odds, 4 settled and independently recomputed. |
| **Liquidity** | Keeper house money (25 mUSDC per market), not external LPs. |
| **Keeper** | Running on a free-tier devnet wallet. Creates the next daily series after each close, observes and settles without intervention. |
| **Resolution** | 4/4 settled through the Pyth median. Zero fallback settlements. |
| **Audit** | None. pm-AMM has its own upgrade authority. |
| **Mainnet** | Code-complete and deliberately not launched: no funding for deployment, no independent audit, no legal review. |
| **Hedge input** | Manual position entry. It does not read Jupiter Perps positions yet. |

> Strike pays a fixed amount if a price condition holds at a stated time. It is not insurance,
> it does not reimburse losses, and it does not track intraday wicks.

---

## 11. Run it

```bash
pnpm install
pnpm --filter @strike/sdk build
pnpm --filter @strike/app dev          # http://localhost:3000
```

The app reads `NEXT_PUBLIC_SOLANA_CLUSTER` (fails closed to devnet) and talks to the
same-origin `/api/rpc` proxy; the real upstream lives in server-only `RPC_UPSTREAM_URL`.

Program build, tests and deployment run through WSL on this machine:

```bash
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build --arch v0
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh cargo test -p strike --lib
wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/test-program.sh
```

---

## 12. Links

| | |
|---|---|
| **Live app** | https://strike-finance.vercel.app |
| **Source (MIT)** | https://github.com/invincibleadm-stack/strike |
| **Program** | `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC` |
| **Proof page** | https://strike-finance.vercel.app/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk |
| **Settlement evidence** | [proofs.md](proofs.md) |
| **Metrics** | [metrics.md](metrics.md) |
| **Security review** | [../SECURITY.md](../SECURITY.md) |
| **Demo script** | [demo-script.md](demo-script.md) |

<div align="center">

---

**Resolution should not be a judgment call.**

*Built on pm-AMM and Pyth. Devnet, test money, no audit — and every input published anyway.*

</div>
