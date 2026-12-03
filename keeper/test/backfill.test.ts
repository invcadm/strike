import { describe, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import { fetchHermesUpdate, planBackfill } from "../src/backfill";
import type { StrikeMarketView } from "../src/chain";

const now = 1_000_000;
const market = (over: Partial<StrikeMarketView> = {}): StrikeMarketView => ({
  address: Keypair.generate().publicKey,
  pmMarket: Keypair.generate().publicKey,
  marketId: 7n,
  feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  strikePrice: 7_000_000_000n,
  strikeExpo: -8,
  direction: 0,
  tradingEndTs: now,
  obsStartTs: now,
  bucketSecs: 120,
  bucketCount: 15,
  minFilled: 12,
  maxConfBps: 25,
  settleGraceSecs: 60,
  fallbackDelaySecs: 3600,
  prices: new Array(60).fill(0n),
  publishTimes: new Array(60).fill(0),
  filledMask: 0n,
  status: 0,
  settlePrice: 0n,
  winningSide: 0,
  ...over,
});

describe("observation backfill", () => {
  it("targets missing, completed buckets at their midpoint", () => {
    expect(planBackfill(market(), now + 125)).toEqual([{ bucket: 0, targetTs: now + 60 }]);
    expect(planBackfill(market({ filledMask: 1n }), now + 245)).toEqual([{ bucket: 1, targetTs: now + 180 }]);
  });

  it("stops after the fallback deadline", () => {
    expect(planBackfill(market(), now + 1800 + 3600 + 1)).toEqual([]);
  });

  it("fetches signed base64 updates with bearer auth", async () => {
    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          binary: { encoding: "base64", data: ["UE5BVQ=="] },
          parsed: [{ price: { publish_time: now + 61 } }],
        }),
        { status: 200 },
      ),
    );
    const update = await fetchHermesUpdate("https://hermes.example/hermes", "secret", market().feedId, now + 60, fetcher);
    expect(update).toEqual({ binary: "UE5BVQ==", publishTime: now + 61 });
    const [url, init] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.pathname).toBe(`/hermes/v2/updates/price/${now + 60}`);
    expect(url.searchParams.get("encoding")).toBe("base64");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer secret");
  });

  it("returns null when Hermes has no update", async () => {
    expect(
      await fetchHermesUpdate("https://hermes.example", "secret", market().feedId, now, vi.fn(async () => new Response("", { status: 404 }))),
    ).toBeNull();
  });
});
