# AGENTS.md

Strike: Pyth settlement engine for pm-AMM (Solana devnet). Plan: `C:\Users\Dell\.opencode\plan\plan.md`. Day-1 findings: `docs/spikes.md`.

## Layout
- `programs/strike/` Anchor 1.0 program (Rust). Pure logic in `src/logic.rs`, Pyth parser `src/pyth.rs`, hand-built pm-AMM CPIs `src/pm_amm.rs`.
- `packages/strike-sdk/` TS: constants, PDAs, ladder/seed pricing, logic mirror of `logic.rs`, PriceUpdateV2 decoder.
- `scripts/spikes/` CJS spike scripts (`require()` only: `@anchor-lang/core` is CJS).
- `keeper/`, `app/`, `tests/` not built yet.

## Platform quirks
- Windows/PowerShell host, pnpm workspace. **No MSVC linker on Windows**: run every `cargo`/`anchor`/`solana` command in WSL, e.g. `wsl -e bash -lc "cd /mnt/e/hackathon && cargo test -p strike --lib"`.
- Keypairs live in `keys/` (gitignored): `keeper.json` (devnet keeper/admin), `strike-program.json` (program id `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC`). Copy the latter to `target/deploy/strike-keypair.json` before `anchor build/deploy`.
- Public devnet RPC airdrop is closed; get SOL from faucet.solana.com.
- Public `hermes.pyth.network` update endpoints return 401 since the Aug 2026 Pyth Core upgrade. Use the devnet push-feed accounts (no key), or `https://pyth.dourolabs.app/hermes` with `PYTH_API_KEY`.

## Commands
- `pnpm install`
- `pnpm --filter @strike/sdk test` (vitest), single test: `pnpm --filter @strike/sdk exec vitest run -t "ladder"`
- `pnpm --filter @strike/sdk typecheck`
- Rust unit tests (WSL): `cargo test -p strike --lib`
- Spikes: `node scripts/spikes/a4-slippage.cjs [--md]`, `node scripts/spikes/a3-feeds.cjs devnet`, `node scripts/spikes/a3-cadence.cjs 600 compat`
