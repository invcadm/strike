import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import type { PriceUpdateV2 } from "@strike/sdk";
import { ASSETS } from "@strike/sdk";
import type { StrikeMarketView } from "../src/chain";
import { isRetryable, withRetry } from "../src/chain";
import { inWindow, planObservations, planSettlements, FeedSample } from "../src/plan";
import { nextDailyExpiry, nextFastExpiry, planLadder } from "../src/schedule";

const SOL = ASSETS.SOL.feedId;
const S = 1_800_000_000;

function market(over: Partial<StrikeMarketView> = {}): StrikeMarketView {
  return {
    address: Keypair.generate().publicKey,
    pmMarket: Keypair.generate().publicKey,
    marketId: 42n,
    feedId: SOL,
    strikePrice: 7_000_000_000n,
    strikeExpo: -8,
    direction: 0,
    tradingEndTs: S,
    obsStartTs: S,
    bucketSecs: 120,
    bucketCount: 15,
    minFilled: 12,
    settleGraceSecs: 60,
    fallbackDelaySecs: 86_400,
    prices: new Array(60).fill(0n),
    publishTimes: new Array(60).fill(0),
    filledMask: 0n,
    status: 0,
    settlePrice: 0n,
    winningSide: 0,
    ...over,
  };
}

function sample(publishTime: number, over: Partial<PriceUpdateV2> = {}): FeedSample {
  return {
    address: Keypair.generate().publicKey,
    update: {
      writeAuthority: PublicKey.default,
      fullyVerified: true,
      feedId: SOL,
      price: 7_300_000_000n,
      conf: 2_000_000n,
      exponent: -8,
      publishTime,
      prevPublishTime: publishTime - 77,
      postedSlot: 0n,
      ...over,
    },
  };
}

describe("schedule", () => {
  it("daily expiry is the next 20:00 UTC at least 1h away", () => {
    const at = (iso: string) => Date.parse(iso) / 1000;
    expect(nextDailyExpiry(at("2026-12-03T20:30:00Z"), 20)).toBe(at("2026-12-04T20:00:00Z"));
    expect(nextDailyExpiry(at("2026-12-04T10:00:00Z"), 20)).toBe(at("2026-12-04T20:00:00Z"));
    expect(nextDailyExpiry(at("2026-12-04T19:30:00Z"), 20)).toBe(at("2026-12-05T20:00:00Z"));
  });

  it("fast expiry sits on a grid at least one duration ahead", () => {
    expect(nextFastExpiry(1000, 600)).toBe(1800);
    expect(nextFastExpiry(1200, 600)).toBe(1800);
    expect(nextFastExpiry(1201, 600)).toBe(2400);
  });

  it("same inputs give the same ladder and ids (idempotent createSeries)", () => {
    const a = planLadder("daily", "SOL", 73, S - 86_000, S);
    const b = planLadder("daily", "SOL", 73, S - 86_000, S);
    expect(a.map((e) => e.marketId)).toEqual(b.map((e) => e.marketId));
    const f = planLadder("fast", "SOL", 73.04, S - 600, S);
    expect(f.length).toBeGreaterThan(0);
    expect(f.every((e) => e.strike < 73.04)).toBe(true);
  });
});

describe("planObservations", () => {
  it("records into empty buckets and skips out-of-window samples", () => {
    const m = market();
    const plan = planObservations(
      [m],
      new Map([[SOL, [sample(S + 10), sample(S - 5), sample(S + 15 * 120)]]]),
      () => 50,
    );
    expect(plan.map((p) => p.bucket)).toEqual([0]);
  });

  it("keeps the earliest sample per bucket and only replaces later stored updates", () => {
    const stored = market({ filledMask: 1n, publishTimes: [S + 50, ...new Array(59).fill(0)] });
    const plan = planObservations([stored], new Map([[SOL, [sample(S + 70), sample(S + 30), sample(S + 40)]]]), () => 50);
    expect(plan).toHaveLength(1);
    expect(plan[0].publishTime).toBe(S + 30);
    expect(plan[0].replaces).toBe(true);
    expect(planObservations([stored], new Map([[SOL, [sample(S + 60)]]]), () => 50)).toHaveLength(0);
  });

  it("skips partial verification, wrong feed, wide confidence and settled markets", () => {
    const m = market();
    const bad = [
      sample(S + 1, { fullyVerified: false }),
      sample(S + 2, { feedId: ASSETS.ETH.feedId }),
      sample(S + 3, { conf: 7_300_000_000n / 100n }),
    ];
    expect(planObservations([m], new Map([[SOL, bad]]), () => 50)).toHaveLength(0);
    expect(planObservations([market({ status: 1 })], new Map([[SOL, [sample(S + 1)]]]), () => 50)).toHaveLength(0);
  });

  it("inWindow covers [obsStart, windowEnd + slack)", () => {
    const m = market();
    expect(inWindow(m, S - 1)).toBe(false);
    expect(inWindow(m, S)).toBe(true);
    expect(inWindow(m, S + 1800 + 119)).toBe(true);
    expect(inWindow(m, S + 1800 + 120)).toBe(false);
  });
});

describe("planSettlements", () => {
  const full = (2n ** 12n - 1n); // 12 buckets filled
  it("settles after window + grace when enough buckets are filled", () => {
    const m = market({ filledMask: full });
    expect(planSettlements([m], S + 1800 + 59).settle).toHaveLength(0);
    expect(planSettlements([m], S + 1800 + 60).settle).toHaveLength(1);
  });

  it("flags starved windows, then fallback after the delay", () => {
    const m = market({ filledMask: 0b111n });
    expect(planSettlements([m], S + 1860).starved).toHaveLength(1);
    expect(planSettlements([m], S + 1800 + 86_400).needsFallback).toHaveLength(1);
    expect(planSettlements([market({ status: 1, filledMask: full })], S + 99_999).settle).toHaveLength(0);
  });
});

describe("retry", () => {
  it("retries 429/timeouts and gives up on program errors", async () => {
    expect(isRetryable(new Error("429 Too Many Requests"))).toBe(true);
    expect(isRetryable(new Error("custom program error: 0x1771"))).toBe(false);
    let n = 0;
    const v = await withRetry(
      "t",
      async () => {
        if (n++ < 2) throw new Error("fetch failed");
        return 7;
      },
      4,
      1,
      async () => undefined,
    );
    expect(v).toBe(7);
    expect(n).toBe(3);
    let m = 0;
    await expect(
      withRetry("t", async () => {
        m++;
        throw new Error("AlreadySettled");
      }, 4, 1, async () => undefined),
    ).rejects.toThrow("AlreadySettled");
    expect(m).toBe(1);
  });
});
