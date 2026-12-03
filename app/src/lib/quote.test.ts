import { describe, expect, it } from "vitest";
import { estimateSwapOutput, phi, phiInv } from "@pm-amm/sdk/math";
import { poolAt, quoteBuy, quoteSell, sizeForPayout, yesPrice, MAX_SLIPPAGE } from "./quote";

const U = 1_000_000;

/** Pool seeded like pm-AMM's first deposit: max(x, y) = W at price p, then decayed. */
function pool(p: number, seed: number, remainFrac = 1) {
  const u = phiInv(p);
  const cY = u * p + phi(u);
  const cX = cY - u;
  const lEff = (seed / Math.max(cX, cY)) * Math.sqrt(remainFrac);
  return { x: lEff * cX, y: lEff * cY, lEff };
}

describe("quote math", () => {
  it("pool price matches the seed price", () => {
    expect(yesPrice(pool(0.05, 5000 * U))).toBeCloseTo(0.05, 3);
  });

  it("poolAt scales reserves by L_now / L_last and keeps the price of the last accrual", () => {
    const p = pool(0.1, 5000 * U);
    const lZero = p.lEff / Math.sqrt(86_400);
    // stored reserves were accrued at t=0 (L_last = p.lEff); quote one hour later
    const at = poolAt(p.x, p.y, lZero, 86_400, 0, 3600);
    expect(at.lEff).toBeCloseTo(lZero * Math.sqrt(86_400 - 3600), 6);
    expect(at.x / p.x).toBeCloseTo(at.lEff / p.lEff, 9);
    expect(yesPrice(at)).toBeCloseTo(0.1, 3);
    // accrued just now: unchanged
    const same = poolAt(p.x, p.y, lZero, 86_400, 3600, 3600);
    expect(same.x).toBeCloseTo(p.x, 3);
    expect(same.y).toBeCloseTo(p.y, 3);
  });

  it("matches devnet simulateTransaction output for 10 USDC → YES", () => {
    // Raw market state + simulated swap output captured from devnet on 2026-12-01.
    const fixtures = [
      { lZero: 187456.6430228627, x: 33874735.96673391, y: 82077921.34559277, endTs: 1796418000, last: 1795884448, now: 1796139208, sim: 14737315 },
      { lZero: 25158.80138053807, x: 40704754.85320912, y: 9367285.773361064, endTs: 1798549681, last: 1793960973, now: 1796139227, sim: 24685424 },
      { lZero: 575381.8980591813, x: 170059573.66673818, y: 480191198.4102459, endTs: 1797800399, last: 1796092709, now: 1796139237, sim: 14767064 },
      { lZero: 283453.5109333469, x: 149893701.68328038, y: 1413366.586886338, endTs: 1796227206, last: 1796136608, now: 1796139247, sim: 83980019 },
    ];
    for (const f of fixtures) {
      const q = quoteBuy(poolAt(f.x, f.y, f.lZero, f.endTs, f.last, f.now), 10 * U, "yes");
      expect(Math.abs(q.output - f.sim) / f.sim).toBeLessThan(0.002);
      expect(q.minOut).toBeLessThanOrEqual(f.sim);
    }
  });

  it("matches devnet simulateTransaction output for selling 5 YES", () => {
    const fixtures = [
      { lZero: 187456.6430228627, x: 33874735.96673391, y: 82077921.34559277, endTs: 1796418000, last: 1795884448, now: 1796139391, sim: 3077519 },
      { lZero: 25158.80138053807, x: 40704754.85320912, y: 9367285.773361064, endTs: 1798549681, last: 1793960973, now: 1796139398, sim: 1271314 },
      { lZero: 283453.5109333469, x: 149893701.68328038, y: 1413366.586886338, endTs: 1796227206, last: 1796136608, now: 1796139405, sim: 188062 },
    ];
    for (const f of fixtures) {
      const q = quoteSell(poolAt(f.x, f.y, f.lZero, f.endTs, f.last, f.now), 5 * U, "yes");
      expect(Math.abs(q.output - f.sim) / f.sim).toBeLessThan(0.002);
      expect(q.minOut).toBeLessThanOrEqual(f.sim);
    }
  });

  it("buy quotes on 98% of the input and applies slippage to minOut", () => {
    const p = pool(0.2, 5000 * U);
    const q = quoteBuy(p, 10 * U, "yes", 0.01);
    const raw = estimateSwapOutput(p.x, p.y, p.lEff, 10 * U * 0.98, "yes").output;
    expect(q.fee).toBe(0.2 * U);
    expect(q.output).toBe(Math.floor(raw));
    expect(q.minOut).toBe(Math.floor(q.output * 0.99));
    expect(q.avgPrice).toBeGreaterThan(0.2);
  });

  it("sizeForPayout finds the smallest premium for a payout", () => {
    const p = pool(0.05, 5000 * U);
    const q = sizeForPayout(p, 500 * U)!;
    expect(q.output).toBeGreaterThanOrEqual(500 * U);
    expect(quoteBuy(p, q.amountIn - 1, "yes").output).toBeLessThan(500 * U);
    expect(q.amountIn).toBeGreaterThan(0.05 * 500 * U);
  });

  it("sizeForPayout returns null when the pool cannot deliver", () => {
    expect(sizeForPayout(pool(0.95, 100 * U), 1000 * U)).toBeNull();
  });

  it("clamps slippage to MAX_SLIPPAGE", () => {
    const p = pool(0.3, 5000 * U);
    const loose = quoteBuy(p, 10 * U, "yes", 0.9); // absurd input
    const capped = quoteBuy(p, 10 * U, "yes", MAX_SLIPPAGE);
    expect(loose.minOut).toBe(capped.minOut);
    expect(quoteBuy(p, 10 * U, "yes").minOut).toBeGreaterThan(capped.minOut); // tighter default
  });

  it("sell then buy round-trips below the input (fee + spread)", () => {
    const p = pool(0.3, 5000 * U);
    const buy = quoteBuy(p, 100 * U, "yes");
    const sell = quoteSell(p, buy.output, "yes");
    expect(sell.output).toBeLessThan(100 * U);
    expect(sell.output).toBeGreaterThan(90 * U);
    const sellNo = quoteSell(p, 100 * U, "no");
    expect(sellNo.avgPrice).toBeLessThan(0.7);
    expect(sellNo.avgPrice).toBeGreaterThan(0.6);
  });
});
