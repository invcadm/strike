# Security audit — Strike

Date: 2026-12-03. Scope: Next.js web app (`app/`), on-chain program
(`programs/strike/`), keeper (`keeper/`), dependency tree and container config.

Method: source review, production build + live header inspection, `pnpm audit`
(prod and full), secret/source-map scan of the client bundle, and the unit suites.

## Bottom line

| Area | Result |
|---|---|
| Web attack surface | Small: no server write endpoints, no client-side keys, no XSS sinks |
| Headers | All major security headers present and verified live |
| Dependency advisories | **1 high in production** (`bigint-buffer`, no upstream fix); **1 high in dev** (`zod`, spike tooling only) |
| Program | Strong validation; risk is admin-key centralization, not a code bug |
| Tests | **49 passing** (app 16, SDK 16, keeper 17); typecheck and production build clean |
| Remaining launch blockers | Key separation, container hardening, legal review, mainnet deploy |

## What changed in this pass

- Upgraded dev tooling: `vitest` 2 → 4.1.12, `vite` ≥ 6.4.4, `tinypool` ≥ 2.1.2.
  Removed all **4 critical** advisories and most moderates. Full audit: **30 → 2**.
- `esbuild` ≥ 0.28.1 (dev bundler low).
- Moved `@pythnetwork/hermes-client` (and its `zod` dependency) to
  `scripts/devDependencies` so it is no longer counted as shipped code.
- `pnpm audit --prod`: **16 → 1**.

## Dependency advisories (final)

| Sev | Package | Where | Status |
|---|---|---|---|
| High | `bigint-buffer` | `app` via `@solana/spl-token` | **No patched version exists.** Reachable only while decoding attacker-controlled token-account bytes; the program validates accounts. Track upstream. |
| High | `zod` | `scripts` via `@pythnetwork/hermes-client` | Spike tooling only, not deployed. Fix requires zod 4; hermes-client pins ^3.23.8. Accepted. |
| — | everything else | — | cleared via overrides (`postcss`, `stream-json`, `uuid`, `toml`, `vite`, `vitest`, `tinypool`, `esbuild`) |

## Web app

Verified on a production build (`next start`, headers read from a real response):

- **CSP:** `default-src 'self'`; `frame-ancestors 'none'`, `frame-src 'none'`,
  `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
  `connect-src` limited to the configured RPC + `*.solana.com`, `upgrade-insecure-requests`.
- **HSTS**, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` present.
- **`X-Powered-By` suppressed**; no source maps shipped.
- **No secrets** in the client bundle; `NEXT_PUBLIC_*` is only RPC URL, cluster, GitHub URL.
- **No `localStorage` secrets**: only the non-sensitive `strike-theme` preference.
- **No XSS sinks**: no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`,
  `document.cookie`, `postMessage`, `window.open`.
- **One server route**: `/api/rpc`, a 64 KB-capped, 300 req/min per-IP JSON-RPC proxy. It strips client headers, keeps `RPC_UPSTREAM_URL` server-side, and fixes the public mainnet RPC's browser `Origin` 403. No cookies, auth or caching.
- External links use `target="_blank" rel="noreferrer"`.
- Error pages are generic in production; details go to `console.error`.
- Route params (`proof/[id]`) parse `PublicKey` in a try/catch.

Residual web risks:

| Sev | Risk | Action |
|---|---|---|
| Med | CSP needs `script-src 'unsafe-inline'` (Next inline bootstrap) | Adopt a nonce-based CSP via middleware; makes pages dynamic. |
| Med | RPC is trusted for quote inputs (`minOut`) | Use a reputable endpoint; add a second-source sanity check before signing. |
| Low | `img-src https:` broad | Tighten if remote wallet icons are removed. |
| Info | Wallet CSS `@import` of Google Fonts is blocked by CSP | Intentional; modal falls back to the app font. |

## On-chain program

Reviewed every instruction:

- `create_strike_market`: keeper signer + `has_one = keeper`, paused check, feed
  allowlist, direction/strike/bps/end-ts/name validation, pm-market PDA equality check,
  authority PDA signer. Solid.
- `record_observation`: permissionless but validates open status, bucket range,
  Pyth receiver **owner**, full verification, feed id, bucket membership, confidence,
  earliest-in-bucket rule. Solid.
- `settle`: config seeds, `has_one = pm_market`, authority PDA, executable program
  check, window+grace, `filled >= min_filled`, median → verdict → CPI. State written
  before CPI, so a failed CPI reverts the whole transaction. Solid.
- `fallback_settle`: admin signer + `has_one = admin`, side validation, only when
  `filled < min_filled` **and** the fallback delay has passed. This is the intended
  trust hole — admin can override a starved market.
- `update_config`/`set_admin`/`set_paused`/`sweep_fees`: all admin-gated; token
  accounts constrained by mint and authority.

**Program-level findings:** no new code bugs found. The risk is the **single admin /
upgrade authority**, which can override settlements and replace the program. It must be
a multisig/cold key on mainnet, and the keeper hot key must not be the admin.

## Keeper

Env validation now fails fast on out-of-range limits; mainnet defaults are tighter and
no longer leak devnet defaults (collateral mint and RPC fallback were both fixed).
Daily seed cap is enforced in-process — note that a restart resets it, so keep the
keeper wallet's own USDC balance at or below your real daily budget.

## Container

Fixed: both Dockerfiles now run `pnpm prune --prod`, `chown -R node:node /repo`,
and `USER node`, so runtime images carry production dependencies only and do not
run as root. Docker wasn't available in this environment, so verify with
`docker build` before deploying. A `security.txt` is served at
`/.well-known/security.txt`.

## Verification commands

```bash
pnpm audit --prod                 # 1 high (bigint-buffer)
pnpm audit                        # 2 high (bigint-buffer + zod dev-only)
pnpm --filter @strike/sdk test    # 16 passed
pnpm --filter @strike/keeper test # 17 passed
pnpm --filter @strike/app test    # 16 passed
pnpm --filter @strike/app build   # clean
node scripts/verify-settlement.cjs
```

## Priority next steps

1. **Admin/upgrade key → multisig or offline**; keeper hot key separated.
2. ~~Container hardening~~ — done: non-root user, production-only dependencies.
3. **Nonce CSP + second RPC sanity check** for the trading path.
4. **Legal/compliance review** before real money.
5. Run the LiteSVM integration suite against the deployed program, then
   `node scripts/verify-settlement.cjs`.