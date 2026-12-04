# Security notes

Last reviewed: 2026-12-03. Scope: the Next.js app (`app/`), the on-chain program
(`programs/strike/`), and the keeper (`keeper/`). Full write-up with evidence:
`docs/security-audit-2026-12-03.md`.

This file records what was checked, what was fixed, and what is **still required
before real money**. It is not a substitute for an independent audit.

## Trust model (read this first)

- **Settlement is on-chain.** `settle()` computes the median from recorded Pyth
  buckets and CPIs pm-AMM `resolve_market`. No server decides the outcome.
- **The admin key is powerful.** It can `fallback_settle`, `update_config`,
  `set_admin`, `set_paused`, and (while the upgrade authority is live) replace
  the program. `init_config` installs the final admin atomically; mainnet tooling
  requires that admin, deploy payer and keeper to be distinct. The final admin
  must be a multisig/cold key, not a Railway secret.
- **The keeper key is a hot key.** It creates markets, seeds liquidity and posts
  observations. It should **not** be the admin/upgrade authority on mainnet.
- **The app is a convenience layer.** Anyone can verify every settlement with
  `node scripts/verify-settlement.cjs` or the `/proof/<pm-market>` page.

## Fixed in this pass

| Area | Change |
|---|---|
| Headers | Added CSP (frame-ancestors/object-src/base-uri locked down), HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` in `app/next.config.ts`. |
| Dependencies | `pnpm audit --prod` now reports **1 high** (`bigint-buffer`, no upstream fix). Full audit (incl. dev) reports **2 high** (that one plus `zod` in the spike scripts). Cleared via pnpm overrides (`postcss`, `stream-json`, `uuid`, `toml`, `vite`, `vitest` 4, `tinypool`, `esbuild`); `vitest` moved 2 → 4.1.12 and `@pythnetwork/hermes-client` moved to `scripts/devDependencies`. |
| Wallet | Replaced the `localStorage` burner with `@solana/wallet-adapter` (Phantom/Solflare + Wallet Standard). Private keys never touch the app; every tx is signed in the user's wallet. |
| Drip removed | Deleted `app/src/lib/burner.ts`, `useBurnerWallet.ts`, `app/src/lib/drip.ts`, and `app/src/app/api/drip`. There is no server-side SOL hot wallet any more. |
| Cluster config | Added `resolveCluster` (fails closed to devnet) and `collateralMintFor`; app links, collateral mint and the Pyth push oracle are cluster-aware. Mainnet USDC = `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`. |
| Settlement limits | Window/confidence/fallback config is now env-driven and validated (`STRIKE_BUCKET_*`, `STRIKE_MIN_FILLED`, `STRIKE_MAX_CONF_BPS`, `STRIKE_SETTLE_GRACE_SECS`, `STRIKE_FALLBACK_DELAY_SECS`). Default confidence tightened 50 → 25 bps; mainnet fallback delay 1 day → 6 h. |
| Keeper spend caps | `STRIKE_MAX_SEED_USDC`, `STRIKE_DAILY_SEED_CAP_USDC`, `STRIKE_MAX_AUTHORITY_TOPUP` added; env validation fails fast; mainnet defaults are ~20× tighter and the seed default adapts to mainnet. Also fixed mainnet defaults silently pointing at the devnet collateral mint and devnet RPC fallback. |
| Trade slippage | Default min-out tolerance tightened 1% → 0.5%, hard-capped at 5%. |
| Container hardening | Both Dockerfiles run as `USER node` after `chown -R node:node /repo`. `pnpm prune --prod` was removed because it breaks the pnpm workspace binaries; the images keep build deps. `security.txt` added. |
| CI | Added `.github/workflows/ci.yml`: SDK/keeper/app typecheck+test+build+lint, Rust unit tests, dependency audit (critical blocks CI), and a Gitleaks secret scan. LiteSVM integration tests stay local (needs Anchor build + fixtures). |

## Reference review: Roster Finance (Stocklana 1st place)

Reference: <https://hackathons.solana.com/hackathons/stocklana/projects/a3436f56-dc4f-4454-9405-533b48823a52>
(live: <https://www.roster.finance>).

**Design adopted.** Space Grotesk display, Inter body, IBM Plex Mono numerics; one
monochrome triad — charcoal, white, black. Light: white page, charcoal type, black accent.
Dark: charcoal page `#161617`, black panels, white type/accent. The selector is Light/Dark.
Also: 1px rules and 4px radii; dense mono tables; badge/tier chips; four-corner tick frames;
roll-over button text; pixel grid. Tokens live in `app/src/app/globals.css` and are exposed
to Tailwind via `@theme inline`, so both themes work without per-component `dark:` classes.
Red/green are reserved for state.

**Security posture compared** (live headers, 2026-12-03):

| Header | Roster | Strike |
|---|---|---|
| `Content-Security-Policy` | absent | present |
| `Strict-Transport-Security` | absent | present |
| `X-Frame-Options` | absent | `DENY` |
| `X-Content-Type-Options` | absent | `nosniff` |
| `Referrer-Policy` | absent | `strict-origin-when-cross-origin` |
| `X-Powered-By` | `Next.js` | suppressed |

Their repository is private (GitHub returns 404), so only the live surface could be
inspected. **Do not copy their header posture — it is a downgrade.** The architectural
pattern worth taking is the one they describe and this app already uses: the app builds
every transaction and the wallet only signs it, so there is no server-side key custody.

One consequence of our stricter CSP: `@solana/wallet-adapter-react-ui/styles.css` contains
an `@import` of Google's DM Sans, which the CSP blocks. Rather than allowlisting
`fonts.googleapis.com` in `style-src`, the app no longer imports that stylesheet at all:
the adapter's modal classes are styled in `globals.css` on the app's own type and tokens
(`app/src/app/layout.tsx` has the note). That keeps every font self-hosted and the modal
on-palette. Do not add `fonts.googleapis.com` to `style-src`.

## Web app review (2026-12-03)

Verified against a production build (`next start`, headers inspected live):

| Check | Result |
|---|---|
| XSS sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`) | none |
| Client-side secret storage (`localStorage`/`sessionStorage`/cookies) | none for keys; only theme, wallet selection and non-secret pending-transaction recovery data (signature/blockhash expiry) |
| Server write endpoints | `/api/rpc` (rate-limited JSON-RPC proxy) and devnet-only `/api/devnet-faucet` (wallet-address proxy to the public pm-AMM test faucet). No cookies, auth or server keys. |
| `NEXT_PUBLIC_*` exposure | only RPC URL, cluster, GitHub URL (all public by design) |
| Secrets in the client bundle / source maps | none; no `.map` files shipped |
| External links | all `target="_blank"` carry `rel="noreferrer"` |
| `X-Powered-By` | suppressed |
| CSP | present; `frame-ancestors/object-src/base-uri/frame-src` locked, `connect-src` limited to the configured RPC + Solana hosts |
| HSTS / nosniff / frame deny / referrer / permissions | present |
| Route params | `proof/[id]` parses `PublicKey` in a try/catch; no reflected input |
| Error pages | production shows a generic message; details go to `console.error` |

Residual web risks:

| Sev | Risk | Note |
|---|---|---|
| Med | CSP allows `script-src 'unsafe-inline'` (no nonce) | Required by Next's inline bootstrap today. A nonce-based CSP needs middleware and makes pages dynamic; do it if you accept that tradeoff. |
| Med | The RPC is trusted for quote inputs | A malicious/compromised RPC can return reserves that make `minOut` permissive. Use a reputable endpoint; consider a second-source sanity check before signing. |
| Low | `img-src https:` is broad | Images can't exfiltrate data on their own; tighten if you remove remote wallet icons. |
| Low | RPC errors are shown in the UI (truncated to 200 chars) | Mostly RPC/account noise; not secrets. |

Container notes (hardened; Docker not available here, so verify with `docker build`):

- Both Dockerfiles run as `USER node` after `chown -R node:node /repo`. `pnpm prune --prod`
  was removed: it breaks the pnpm workspace binaries (`next: not found`), so the images keep
  build dependencies. `security.txt` is served at `/.well-known/security.txt`.

## Accepted / unresolved (tracked)

| Sev | Issue | Why it remains |
|---|---|---|
| High | `bigint-buffer` buffer overflow (via `spl-token`) | No patched version exists. Only reachable when decoding attacker-controlled token-account bytes; the program validates accounts. Revisit when the upstream fix lands. |
| High | `zod` memory exhaustion (via `@pythnetwork/hermes-client`) | Only imported by `scripts/` spikes, which are not deployed. Upgrading is a zod 3→4 major bump; schedule with the spike rewrite. |
| Low | RPC proxy limiter backend availability | Production uses private Railway Redis through server-only `REDIS_URL`; `/api/rpc` also supports Upstash REST. If the shared backend is unavailable, requests fail closed. Keep Redis monitored and single-region close to the app. |
| Low | Branch protection | CI and secret scanning added (`.github/workflows/ci.yml`); enable branch protection in GitHub settings. |
| Med | `fallback_settle` can override a settlement | Gated by `fallback_delay_secs` and logged, but still admin power. Replace with a dispute window for mainnet. |
| Low | `NEXT_PUBLIC_RPC_URL` is public | Do not put a keyed RPC URL there. Use a keyless/proxied endpoint. |

## Before a public real-money launch (blockers)

1. ~~Replace the burner wallet~~ — done: `@solana/wallet-adapter` (Phantom/Solflare).
2. ~~Remove the faucet/drip/burner code~~ — done: the route and files are deleted.
3. Split keys: cold/multisig admin + upgrade authority; separate hot keeper key.
4. Deploy the program to mainnet and verify the config (`init`) matches the
   intended limits.
5. Fund the keeper with real SOL/USDC and set conservative spend caps.
6. Legal/compliance review. This repo is a hackathon project; it has none.
7. Run the LiteSVM integration suite and `node scripts/verify-settlement.cjs`
   against the deployed program.

## Reporting

Do not open a public issue for a vulnerability. Contact the maintainers privately
(add a dedicated address before launch).