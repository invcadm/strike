import { describe, expect, it } from "vitest";
import {
  ASSETS,
  buildLadder,
  clampBps,
  deriveMarketId,
  fairProbability,
  marketName,
  normCdf,
  roundToTick,
  toFixedRaw,
  fromFixedRaw,
  DIRECTION_ABOVE,
  DIRECTION_BELOW,
} from "../src";

const END = Date.UTC(2026, 11, 4, 20, 0, 0) / 1000;
const NOW = END - 23.5 * 3600;

describe("pricing", () => {
  it("normCdf matches reference points", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normCdf(-1.645)).toBeCloseTo(0.05, 3);
    expect(normCdf(-9)).toBe(0);
    expect(normCdf(9)).toBe(1);
  });

  it("fair probability is symmetric between Below and Above", () => {
    const b = fairProbability(100, 95, 0.75, 86400, 0);
    const a = fairProbability(100, 95, 0.75, 86400, 1);
    expect(a + b).toBeCloseTo(1, 9);
    expect(b).toBeGreaterThan(0.01);
    expect(b).toBeLessThan(0.2);
  });

  it("clamps bps to pm-AMM range", () => {
    expect(clampBps(0.001)).toBe(100);
    expect(clampBps(0.999)).toBe(9900);
    expect(clampBps(0.0512)).toBe(512);
  });

  it("rounds to tick", () => {
    expect(roundToTick(70.87, 0.5)).toBe(71);
    expect(roundToTick(70.74, 0.5)).toBe(70.5);
    expect(roundToTick(58_123, 250)).toBe(58_000);
  });
});

describe("fixed point", () => {
  it("converts without float drift", () => {
    expect(toFixedRaw(118, -8)).toBe(11_800_000_000n);
    expect(toFixedRaw(70.5, -8)).toBe(7_050_000_000n);
    expect(toFixedRaw(0.1, -8)).toBe(10_000_000n);
    expect(fromFixedRaw(7_050_000_000n, -8)).toBeCloseTo(70.5, 9);
  });
});

describe("names and ids", () => {
  it("builds names within 64 bytes", () => {
    expect(marketName("SOL", DIRECTION_BELOW, 118, END)).toBe("STRIKE SOL<118.00 2026-12-04 20:00Z");
    expect(marketName("ETH", DIRECTION_ABOVE, 2450, END)).toBe("STRIKE ETH>2450 2026-12-04 20:00Z");
    expect(marketName("BTC", DIRECTION_BELOW, 1_234_567_890, END).length).toBeLessThanOrEqual(64);
  });

  it("derives deterministic, distinct market ids", () => {
    const a = deriveMarketId("SOL", 0, 11_800_000_000n, END);
    expect(deriveMarketId("SOL", 0, 11_800_000_000n, END)).toBe(a);
    expect(deriveMarketId("SOL", 1, 11_800_000_000n, END)).not.toBe(a);
    expect(deriveMarketId("SOL", 0, 11_800_000_000n, END + 1)).not.toBe(a);
    expect(deriveMarketId("SOL", 0, 11_800_000_000n, END, "v2")).not.toBe(a);
    expect(a).toBeLessThan(1n << 64n);
  });
});

describe("ladder", () => {
  it("snapshot for SOL at $73, 23.5h, sigma 0.75", () => {
    const ladder = buildLadder({ asset: "SOL", spot: 73, nowTs: NOW, tradingEndTs: END });
    expect(
      ladder.map((e) => ({ strike: e.strike, bps: e.initialPriceBps, name: e.name })),
    ).toMatchInlineSnapshot(`
      [
        {
          "bps": 2373,
          "name": "STRIKE SOL<71.00 2026-12-04 20:00Z",
          "strike": 71,
        },
        {
          "bps": 1030,
          "name": "STRIKE SOL<69.50 2026-12-04 20:00Z",
          "strike": 69.5,
        },
      ]
    `);
    for (const e of ladder) {
      expect(e.fairP).toBeGreaterThanOrEqual(0.02);
      expect(e.fairP).toBeLessThanOrEqual(0.5);
      expect(e.strikeExpo).toBe(ASSETS.SOL.expo);
    }
  });

  it("skips duplicates and out-of-range strikes", () => {
    const ladder = buildLadder({
      asset: "SOL",
      spot: 73,
      nowTs: NOW,
      tradingEndTs: END,
      offsets: [0.001, 0.002, 0.5],
      directions: [DIRECTION_BELOW, DIRECTION_ABOVE],
    });
    const keys = ladder.map((e) => `${e.direction}:${e.strike}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(ladder.every((e) => e.fairP >= 0.02 && e.fairP <= 0.5)).toBe(true);
  });
});
