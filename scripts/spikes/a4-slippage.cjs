// Spike A4: slippage for a $500-payout YES buy at low odds, vs seed size and time left.
//
// Model (matches pm-AMM on-chain calibration):
//   u = PhiInv(p), cY = u*p + phi(u), cX = cY - u
//   first deposit W at T0 secs before expiry => L_eff0 = W / max(cX, cY)
//   L_eff(t) = L_eff0 * sqrt(rem / T0)   (dC_t releases reserves to LPs over time)
//   reserves at price p: y = L_eff*cY, x = L_eff*cX
// Buy: 2% fee off the USDC leg, then estimateSwapOutput on the net amount.
//
//   node spikes/a4-slippage.cjs
const { estimateSwapOutput, phiInv, phi } = require("@pm-amm/sdk/math");

const FEE = 0.02;
const PAYOUT = 500; // target winning tokens (= USDC paid if YES)

function reserves(p, lEff) {
  const u = phiInv(p);
  const cY = u * p + phi(u);
  const cX = cY - u;
  return { x: lEff * cX, y: lEff * cY, cMax: Math.max(cX, cY) };
}

function lEff0For(W, p) {
  const { cMax } = reserves(p, 1);
  return W / cMax;
}

// smallest USDC in (gross, incl. fee) that yields >= PAYOUT YES tokens
function premiumFor(x, y, lEff, payout) {
  let lo = 0;
  let hi = payout * 2;
  const out = (a) => estimateSwapOutput(x, y, lEff, a * (1 - FEE), "yes").output;
  if (out(hi) < payout) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (out(mid) >= payout) hi = mid;
    else lo = mid;
  }
  const r = estimateSwapOutput(x, y, lEff, hi * (1 - FEE), "yes");
  return { premium: hi, priceAfter: r.priceAfter };
}

const DAY = 86400;
const seeds = [1000, 5000, 20000];
const pricesBps = [200, 300, 500, 1000];
const remainings = [
  ["23h", 23 * 3600],
  ["12h", 12 * 3600],
  ["4h", 4 * 3600],
  ["1h", 3600],
  ["15m", 900],
];

const rows = [];
for (const W of seeds) {
  for (const bps of pricesBps) {
    const p = bps / 10000;
    const l0 = lEff0For(W, p);
    for (const [label, rem] of remainings) {
      const lEff = l0 * Math.sqrt(rem / DAY);
      const { x, y } = reserves(p, lEff);
      const q = premiumFor(x, y, lEff, PAYOUT);
      const fair = p * PAYOUT;
      rows.push({
        seed: W,
        p: `${(p * 100).toFixed(0)}%`,
        left: label,
        fair: fair.toFixed(2),
        premium: q ? q.premium.toFixed(2) : "n/a",
        avgPx: q ? `${((q.premium / PAYOUT) * 100).toFixed(2)}%` : "n/a",
        overFair: q ? `${(((q.premium - fair) / fair) * 100).toFixed(1)}%` : "n/a",
        pAfter: q ? `${(q.priceAfter * 100).toFixed(2)}%` : "n/a",
      });
    }
  }
}

console.table(rows);

// markdown for docs/spikes.md
const hdr = "| seed | p | time left | fair | premium (incl. 2% fee) | avg price | over fair | p after |";
const sep = "|---|---|---|---|---|---|---|---|";
const md = rows.map(
  (r) =>
    `| ${r.seed} | ${r.p} | ${r.left} | ${r.fair} | ${r.premium} | ${r.avgPx} | ${r.overFair} | ${r.pAfter} |`,
);
if (process.argv.includes("--md")) console.log([hdr, sep, ...md].join("\n"));
