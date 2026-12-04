# AGENTS.md

Strike: Pyth settlement engine for pm-AMM (Solana devnet). `README.md` is the canonical overview; `docs/devnet.md` has live devnet addresses/ops notes. Plan: `C:\Users\Dell\.opencode\plan\plan.md`. Day-1 findings: `docs/spikes.md`.

## Layout
- `programs/strike/` Anchor 1.2.2 program (Rust). Pure logic in `src/logic.rs`, Pyth parser `src/pyth.rs`, hand-built pm-AMM CPIs `src/pm_amm.rs`.
- `packages/strike-sdk/` TS: constants, PDAs, ladder/seed pricing, logic mirror of `logic.rs`, PriceUpdateV2 decoder.
- `scripts/spikes/` CJS spike scripts (`require()` only: `@anchor-lang/core` is CJS).
- `keeper/` (`@strike/keeper`) Node TS → CJS via tsup: jobs in `src/jobs.ts`, pure planners in `src/plan.ts`/`src/schedule.ts`, devnet e2e in `src/e2e.ts`, env/CLI parsing in `src/env.ts`.
- `tests/` (`@strike/tests`) LiteSVM integration suite (`harness.ts`, `strike.test.ts`) using devnet pm-AMM/Metaplex binaries from `tests/fixtures/`.
- `app/` (`@strike/app`) Next.js 15 app. `src/app/` routes (`markets/[id]`, `proof/[id]`, `hedge`, `portfolio`, `stats`); shared logic in `src/lib/`.
- `app/src/app/globals.css` is the design system: paper/ink editorial layout (Space Grotesk display, Inter body, IBM Plex Mono numerics, Instrument Serif italic for emphasis) over a monochrome palette with a single ink accent. Light = white paper, near-black ink; dark = `#0b0b0c` paper, white ink. Depth is CSS 3D (`stage`/`deck`/`plate`, `hero-stack.tsx`) and layered shadow (`sheet`), never glow. Layout is hairlines (`border-t border-line`), not card grids; `Sheet` is the only raised surface (trade panel). Exposed to Tailwind via `@theme inline`. Theme = `data-theme` on `<html>` (`theme-toggle.tsx` is a light/dark selector, persisted as `strike-theme`); red/green only for state. Use `num`/`eyebrow`/`display`/`serif`/`table`/`chip`/`meter` utilities rather than ad-hoc styles. Mobile: nav collapses into a sheet menu under `md`; tables get a stacked list under `md`.

## Platform quirks
- Windows/PowerShell host, pnpm workspace. **No MSVC linker on Windows**: run every `cargo`/`anchor`/`solana` command in WSL through the wrapper (sets PATH, cds to repo root): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh <cmd>`. Don't inline `$VAR`s in `wsl -e bash -lc "..."` from PowerShell; put multi-step logic in a script under `scripts/`.
- WSL toolchain: Anchor 1.2.2 (avm), Agave 3.0.14, platform-tools v1.57 (`scripts/fetch-platform-tools.sh`), Node 24 at `~/node24` (Node 22 crashes LiteSVM: litesvm#171). Fresh setup: `scripts/setup-wsl.sh` (apt uses the Azure mirror; archive.ubuntu.com times out from WSL).
- Keypairs live in `keys/` (gitignored): `keeper.json` (devnet keeper/admin), `strike-program.json` (program id `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC`). Copy the latter to `target/deploy/strike-keypair.json` before `anchor build/deploy`.
- Public devnet RPC airdrop is closed; get SOL from faucet.solana.com.
- Public `hermes.pyth.network` update endpoints return 401 since the Aug 2026 Pyth Core upgrade. Use the devnet push-feed accounts (no key), or `https://pyth.dourolabs.app/hermes` with `PYTH_API_KEY`.
- Inside vitest, BN#toString is unreliable for large u64s; assert on raw account bytes instead.
- `pnpm install` also pulls linux x64/glibc binaries (`pnpm-workspace.yaml` `supportedArchitectures`) so the same `node_modules` works from WSL/LiteSVM — don't trim that config.
- Deploy with `scripts/deploy-devnet.sh` (wraps `solana program deploy`), **not** `anchor deploy`: Anchor 1.2.2 runs `anchor idl init` via npm, which fails in WSL *after* the program is already live, so a non-zero `anchor deploy` may still have succeeded. Needs `target/deploy/strike-keypair.json` (copy of `keys/strike-program.json`).

## Security / mainnet
- `SECURITY.md` holds the audit findings, accepted risks, and the launch blockers. `docs/security-audit-2026-12-03.md` is the full evidence write-up. `docs/mainnet.md` is the deploy runbook. Read both before touching mainnet.
- Cluster is chosen by `NEXT_PUBLIC_SOLANA_CLUSTER` / `STRIKE_CLUSTER` and **fails closed to devnet**: only `mainnet-beta` selects real USDC + the Pyth core oracle.
- Never put a keyed RPC URL in `NEXT_PUBLIC_RPC_URL` — it is inlined into the browser bundle.
- Burner keys and `/api/drip` are removed. Wallet = `@solana/wallet-adapter` (`app/src/lib/useStrikeWallet.ts`); keys stay in the user's wallet.
- Settlement config is immutable after `init`; changing `STRIKE_BUCKET_*` later needs a program/config change, not just an env edit.

- `.github/workflows/ci.yml` runs SDK/keeper/app typecheck+test+build+lint, Rust unit tests, `pnpm audit` (critical fails CI), and a Gitleaks secret scan. LiteSVM integration tests are local-only (they need `anchor build` + `tests/fixtures`).

## Commands
- `pnpm install`
- Build program + IDL (WSL): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build --arch v0` → `target/deploy/strike.so`, `target/idl/strike.json`
- Rust unit tests (WSL): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh cargo test -p strike --lib`
- Program integration tests, LiteSVM (WSL, needs anchor build first): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/test-program.sh` (single test: append `-t "settle"`)
- SDK: `pnpm --filter @strike/sdk test | typecheck | build`; single test: `pnpm --filter @strike/sdk exec vitest run -t "ladder"`
- Keeper: `pnpm --filter @strike/keeper test | typecheck | build`, then `node keeper/dist/index.js <init|run|create|observe|settle|status|verify-config|pause|unpause|set-admin|e2e> [--series daily|fast] [--dry-run]` (build the SDK first; reads `target/idl/strike.json`). Env overrides in `keeper/src/env.ts`: `RPC_URL`, `STRIKE_CLUSTER`, `KEEPER_KEYPAIR_JSON`, `COLLATERAL_MINT`, `STRIKE_SEED_USDC`, `STRIKE_IDL`, `DRY_RUN=1`. Settlement limits (`init` only): `STRIKE_BUCKET_SECS`, `STRIKE_BUCKET_COUNT`, `STRIKE_MIN_FILLED`, `STRIKE_MAX_CONF_BPS`, `STRIKE_SETTLE_GRACE_SECS`, `STRIKE_FALLBACK_DELAY_SECS`. Spend ceilings: `STRIKE_MAX_SEED_USDC`, `STRIKE_DAILY_SEED_CAP_USDC`, `STRIKE_MAX_AUTHORITY_TOPUP` — invalid values throw at startup. Durable state: `STRIKE_PENDING_SEEDS_PATH`, `STRIKE_SPEND_LEDGER_PATH` (persistent volume). Backfill: `PYTH_CORE_API_KEY` (preferred) or `PYTH_API_KEY`, optional `PYTH_HERMES_URL`. Pro-only keys get HTTP 429 on Core Hermes updates.
- App: `pnpm --filter @strike/app dev | build | typecheck | test | lint`. `NEXT_PUBLIC_RPC_URL`/`NEXT_PUBLIC_GITHUB_URL`/`NEXT_PUBLIC_SOLANA_CLUSTER` are inlined at build time; use the same-origin `/api/rpc` proxy and put the real upstream in server-only `RPC_UPSTREAM_URL`. `GET /api/rpc` is health. Optional distributed rate limit: server-only `REDIS_URL` (Railway Redis in production) or `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`; optional caps `RPC_RATE_LIMIT_PER_MINUTE`, `RPC_MAX_RESPONSE_BYTES`, `RPC_MAX_CONCURRENT`. Wallet = `@solana/wallet-adapter` (see `app/src/lib/useStrikeWallet.ts`); there is no burner or `/api/drip`.
- Deploy to devnet (build keeper first): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/deploy-devnet.sh` (deploys, then `init_config`).
- Deploy the web app to Vercel: `vercel deploy --prod --yes` from the repo root (project `strike`, rootDirectory `app`; `.vercelignore` keeps toolchain output out of the upload). Server env: `STRIKE_CLUSTER`, `RPC_UPSTREAM_URL`; build env: `NEXT_PUBLIC_SOLANA_CLUSTER=devnet`, `NEXT_PUBLIC_RPC_URL=/api/rpc`, `NEXT_PUBLIC_GITHUB_URL`.
- Deploy to mainnet: `CONFIRM_MAINNET=1 wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/deploy-mainnet.sh` (also requires `MAINNET_DEPLOY_KEYPAIR`, confirmed `MAINNET_UPGRADE_AUTHORITY`, confirmed `MAINNET_CONFIG_ADMIN`, mainnet cluster/USDC; real SOL, ~1.7 SOL net).
- Mainnet preflight (read-only): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/mainnet-preflight.sh`.
- Audit/ops scripts: `node scripts/verify-settlement.cjs` (recompute verdicts from on-chain buckets), `node scripts/metrics.cjs`, `node scripts/devnet-status.cjs`, `node scripts/test-drip.cjs`.
- Spikes: `node scripts/spikes/a4-slippage.cjs [--md]`, `node scripts/spikes/a3-feeds.cjs devnet`, `node scripts/spikes/a3-cadence.cjs 600 compat`
- Refresh devnet fixtures (pm-AMM/Metaplex .so, Pyth accounts): `node scripts/dump-fixtures.cjs`
