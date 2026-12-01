# AGENTS.md

Strike: Pyth settlement engine for pm-AMM (Solana devnet). Plan: `C:\Users\Dell\.opencode\plan\plan.md`. Day-1 findings: `docs/spikes.md`.

## Layout
- `programs/strike/` Anchor 1.2.2 program (Rust). Pure logic in `src/logic.rs`, Pyth parser `src/pyth.rs`, hand-built pm-AMM CPIs `src/pm_amm.rs`.
- `packages/strike-sdk/` TS: constants, PDAs, ladder/seed pricing, logic mirror of `logic.rs`, PriceUpdateV2 decoder.
- `scripts/spikes/` CJS spike scripts (`require()` only: `@anchor-lang/core` is CJS).
- `keeper/` Node keeper (TS → CJS via tsup): jobs in `src/jobs.ts`, pure planners in `src/plan.ts`/`src/schedule.ts`, devnet e2e in `src/e2e.ts`.
- `tests/` LiteSVM integration suite (`harness.ts`, `strike.test.ts`) using devnet pm-AMM/Metaplex binaries from `tests/fixtures/`.
- `app/` Next.js frontend.

## Platform quirks
- Windows/PowerShell host, pnpm workspace. **No MSVC linker on Windows**: run every `cargo`/`anchor`/`solana` command in WSL through the wrapper (sets PATH, cds to repo root): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh <cmd>`. Don't inline `$VAR`s in `wsl -e bash -lc "..."` from PowerShell; put multi-step logic in a script under `scripts/`.
- WSL toolchain: Anchor 1.2.2 (avm), Agave 3.0.14, platform-tools v1.57 (`scripts/fetch-platform-tools.sh`), Node 24 at `~/node24` (Node 22 crashes LiteSVM: litesvm#171). Fresh setup: `scripts/setup-wsl.sh` (apt uses the Azure mirror; archive.ubuntu.com times out from WSL).
- Keypairs live in `keys/` (gitignored): `keeper.json` (devnet keeper/admin), `strike-program.json` (program id `7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC`). Copy the latter to `target/deploy/strike-keypair.json` before `anchor build/deploy`.
- Public devnet RPC airdrop is closed; get SOL from faucet.solana.com.
- Public `hermes.pyth.network` update endpoints return 401 since the Aug 2026 Pyth Core upgrade. Use the devnet push-feed accounts (no key), or `https://pyth.dourolabs.app/hermes` with `PYTH_API_KEY`.
- Inside vitest, BN#toString is unreliable for large u64s; assert on raw account bytes instead.

## Commands
- `pnpm install`
- Build program + IDL (WSL): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh anchor build --arch v0` → `target/deploy/strike.so`, `target/idl/strike.json`
- Rust unit tests (WSL): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh cargo test -p strike --lib`
- Program integration tests, LiteSVM (WSL, needs anchor build first): `wsl -e bash /mnt/e/hackathon/scripts/wsl.sh bash scripts/test-program.sh` (single test: append `-t "settle"`)
- SDK: `pnpm --filter @strike/sdk test | typecheck | build`; single test: `pnpm --filter @strike/sdk exec vitest run -t "ladder"`
- Keeper: `pnpm --filter @strike/keeper test | typecheck | build`, then `node keeper/dist/index.js <init|run|create|observe|settle|status|e2e> [--series daily|fast] [--dry-run]` (build the SDK first; reads `target/idl/strike.json`)
- Spikes: `node scripts/spikes/a4-slippage.cjs [--md]`, `node scripts/spikes/a3-feeds.cjs devnet`, `node scripts/spikes/a3-cadence.cjs 600 compat`
- Refresh devnet fixtures (pm-AMM/Metaplex .so, Pyth accounts): `node scripts/dump-fixtures.cjs`
