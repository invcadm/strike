# YouTube upload pack

Two files, both rendered from the same cue sheet as the picture:

| File | Duration | Size | Use |
|---|---|---|---|
| `out/strike-pitch.mp4` | 1:02 | ~3.3 MB | Pitch / demo video |
| `out/strike-technical.mp4` | 1:37 | ~5.3 MB | Technical walkthrough |
| `out/thumb-pitch.png` | 1280×720 | — | Thumbnail for the pitch |
| `out/thumb-technical.png` | 1280×720 | — | Thumbnail for the technical |

Specs: 1920×1080, 30 fps, H.264 High, yuv420p, AAC 48 kHz stereo, −19 LUFS, −1.5 dBTP ceiling, faststart.

---

## Video 1 — pitch

**Title**

```
Strike — a price market that settles itself (Pyth × pm-AMM)
```

**Description**

```
Strike is an open-source settlement engine for pm-AMM on Solana.

pm-AMM markets are resolved by whoever created them. Strike replaces that key with a program: it becomes the market authority through CPI, records fully verified Pyth updates into 15 fixed buckets after trading closes, takes the lower median, and resolves pm-AMM on-chain. On top of it, daily SOL price markets give a perp trader a way to hedge the price where they get liquidated.

Live app: https://strike-finance.vercel.app
Source (MIT): https://github.com/invincibleadm-stack/strike
Proof page: https://strike-finance.vercel.app/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk
Program: 7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC

Devnet, test USDC, no real money. No independent audit. Mainnet is code-complete and deliberately not launched: no funding for deploy, audit or legal review.

Chapters
00:00 The claim
00:05 The problem
00:12 The fix
00:20 The rule
00:32 The proof
00:41 The product
00:49 What is real
00:56 Close
```

**Tags**

```
solana, pyth, prediction markets, pm-amm, defi, settlement, oracle, anchor, devnet, hackathon
```

**Settings:** Category *Science & Technology* · Visibility **Unlisted** · Not made for kids · Language English.

---

## Video 2 — technical

**Title**

```
Strike — how the settlement works, step by step (Solana / Anchor)
```

**Description**

```
A technical walkthrough of Strike's settlement path.

00:00 Intro
00:06 Architecture: app, RPC proxy, keeper, program, pm-AMM, Pyth
00:21 Create — the program becomes the market authority via CPI
00:37 Observe — 15 buckets of 120s, earliest verified update wins
00:55 Settle — lower median in, verdict out, resolve_market by CPI
01:11 Verify — recompute every settlement from on-chain buckets
01:23 Tests — 126 across Rust, LiteSVM, SDK, keeper, app, verifier
01:32 Close

Real numbers in the video are from devnet market FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk: 15/15 buckets, median 72.2922, strike 72.25, verdict NO.

Source: https://github.com/invincibleadm-stack/strike
Live app: https://strike-finance.vercel.app
Verifier: node scripts/verify-settlement.cjs
```

**Tags**

```
solana, anchor, rust, pyth, pm-amm, smart contract, oracle, settlement, litesvm, defi
```

**Settings:** Category *Science & Technology* · Visibility **Unlisted** · Not made for kids · Language English.

---

## Upload (CLI or web)

Web: <https://studio.youtube.com> → Create → Upload videos → select the file → paste the title/description above → set **Unlisted** → Save.

CLI, if the channel is already authorised:

```bash
# one-time OAuth, stores a token locally
yt-dlp --version           # optional, for a sanity check of the mp4
# or use the YouTube Data API v3 with an OAuth client you own
```

There is no API key in this repository and none was used: uploading needs the channel owner's OAuth consent. The files above are the deliverable; upload takes about a minute each.

---

## What was generated, and how

- Picture: HTML/CSS driven by `renderAt(t)` — every frame is a pure function of time, seeded, no wall-clock, no physics. Verified byte-identical across two browser contexts (`determinism.mjs`).
- Sound: synthesised locally in `sound.py` — a quiet A-minor pad plus soft ticks and one thud per scene change. No samples, no licensed music, no AI model, no API key.
- Cue sheet: `render/*.cues.json`, generated from the scene markup, so audio and picture cannot drift.
