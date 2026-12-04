# 2-minute demo script

Live app: https://hackathon-production-c05175ae.up.railway.app

## Before recording

1. Use a devnet wallet with a little devnet SOL for fees.
2. Open the app wallet menu and click **Get 1,000 test USDC**.
3. Confirm the wallet network is **Devnet**.
4. Keep these tabs open:
   - `/markets`
   - `/markets/HfMFT4orccEqPphdiihWJjajbAGuMYMY8zoMXCjaKwjn`
   - `/proof/FznLZmpHLMwcpqQtmRj9aYNXKdupd4AXugdRvbv2ZLpk`
   - `/stats`

## 0:00–0:20 — problem

"pm-AMM markets are resolved by the market creator. If that one key can type the winner, a price market is only as neutral as its creator. Strike replaces that with an on-chain settlement program."

Show: home page and live SOL price.

## 0:20–0:40 — live markets

Open `/markets`.

"These are real pm-AMM markets on devnet. The market authority is the Strike PDA, not a wallet. Two daily markets are open; four earlier markets are settled and each links to proof."

## 0:40–1:05 — get funds and trade

1. Connect Phantom or Solflare on devnet.
2. Open wallet menu → **Get 1,000 test USDC**.
3. Open the `<66.00` market.
4. Buy a small amount of YES at the quoted price, e.g. `1 USDC`.
5. Approve in wallet and show the confirmed transaction.

Say: "The app quotes the pm-AMM curve, applies the 2% fee, and sends a minimum-output bound. The wallet signs; the app holds no key."

## 1:05–1:20 — portfolio

Open `/portfolio`.

"Tokens appear immediately. Before expiry they can be sold back into pm-AMM. After resolution the winning side claims 1 USDC per token."

## 1:20–1:45 — proof

Open the settled proof page.

"Trading stops at 20:00 UTC. Then a 30-minute window records the earliest fully verified Pyth update in each two-minute bucket. The program takes the lower median, compares it with the strike, and resolves pm-AMM by CPI. This page shows every bucket, its Pyth publish time, the median, the verdict, and pm-AMM's own result. Ties settle NO."

Mention `/stats`:

"Six markets created, four settled, bucket fill quality and creator fees are computed from chain."

## 1:45–2:00 — engineering and honesty

"Strike is open source: Anchor program, TypeScript SDK, keeper, LiteSVM tests against the real pm-AMM binary, and a verifier that recomputes every settlement. This build uses test money only. Mainnet is not launched because the project has no audit, legal review or funding. Devnet keeps the full product demonstrable without pretending it is production money."

## Closing line

"Strike makes prediction-market resolution computable and auditable. The proof page is the product."
