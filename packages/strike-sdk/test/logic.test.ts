import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import {
  bucketIndex,
  bucketRange,
  confOk,
  decodePriceUpdateV2,
  filledCount,
  lowerMedian,
  pmMarketPda,
  pythFeedAccount,
  verdict,
  windowEnd,
  ASSETS,
  PRICE_UPDATE_V2_DISCRIMINATOR,
  USDC_MINT_MAINNET,
  collateralMintFor,
  resolveCluster,
} from "../src";

describe("logic mirror (matches logic.rs tests)", () => {
  it("bucket boundaries", () => {
    const s = 1000;
    expect(bucketIndex(s, 60, 30, s)).toBe(0);
    expect(bucketIndex(s, 60, 30, s + 59)).toBe(0);
    expect(bucketIndex(s, 60, 30, s + 60)).toBe(1);
    expect(bucketIndex(s, 60, 30, s + 1799)).toBe(29);
    expect(bucketIndex(s, 60, 30, s + 1800)).toBeNull();
    expect(bucketIndex(s, 60, 30, s - 1)).toBeNull();
    expect(bucketRange(s, 60, 2)).toEqual([s + 120, s + 180]);
    expect(windowEnd(s, 60, 30)).toBe(s + 1800);
  });

  it("confidence", () => {
    expect(confOk(10_000n, 50n, 50)).toBe(true);
    expect(confOk(10_000n, 51n, 50)).toBe(false);
    expect(confOk(0n, 0n, 50)).toBe(false);
  });

  it("median and verdict", () => {
    const p = [5n, 1n, 4n, 2n, 3n];
    expect(lowerMedian(p, 0b11111n, 5)).toBe(3n);
    expect(lowerMedian(p, 0b01111n, 5)).toBe(2n);
    expect(lowerMedian(p, 0n, 5)).toBeNull();
    expect(filledCount(0b1011n, 4)).toBe(3);
    expect(verdict(0, 99n, 100n)).toBe(1);
    expect(verdict(0, 100n, 100n)).toBe(2);
    expect(verdict(1, 101n, 100n)).toBe(1);
    expect(verdict(1, 100n, 100n)).toBe(2);
  });
});

describe("pda", () => {
  it("matches known devnet addresses", () => {
    // Verified against devnet on 2026-12-01 (scripts/spikes/a3-feeds.cjs).
    expect(pythFeedAccount(ASSETS.SOL.feedId).toBase58()).toBe("7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE");
    expect(
      pythFeedAccount(ASSETS.SOL.feedId, 0, new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT")).toBase58(),
    ).toBe("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
    expect(pmMarketPda(1n)).toBeInstanceOf(PublicKey);
  });
});

describe("cluster resolution", () => {
  it("fails closed to devnet unless explicitly mainnet", () => {
    expect(resolveCluster(undefined)).toBe("devnet");
    expect(resolveCluster("devnet")).toBe("devnet");
    expect(resolveCluster("localnet")).toBe("devnet");
    expect(resolveCluster("mainnet-beta")).toBe("mainnet-beta");
  });

  it("maps the right collateral mint per cluster", () => {
    expect(collateralMintFor("mainnet-beta")).toEqual(USDC_MINT_MAINNET);
    expect(collateralMintFor("devnet").toBase58()).toBe("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
  });
});

describe("PriceUpdateV2 decoder", () => {
  it("decodes full and partial verification", () => {
    const build = (tag: number) => {
      const parts: number[] = [...PRICE_UPDATE_V2_DISCRIMINATOR, ...new Array(32).fill(9), tag];
      if (tag === 0) parts.push(5);
      const buf = new Uint8Array(parts.length + 32 + 8 + 8 + 4 + 8 + 8 + 16 + 8);
      buf.set(parts);
      let o = parts.length;
      buf.set(new Array(32).fill(7), o);
      o += 32;
      const dv = new DataView(buf.buffer);
      dv.setBigInt64(o, 7_306_200_000n, true);
      dv.setBigUint64(o + 8, 2_590_000n, true);
      dv.setInt32(o + 16, -8, true);
      dv.setBigInt64(o + 20, 1_796_134_897n, true);
      return buf;
    };
    const full = decodePriceUpdateV2(build(1));
    expect(full.fullyVerified).toBe(true);
    expect(full.price).toBe(7_306_200_000n);
    expect(full.exponent).toBe(-8);
    expect(full.publishTime).toBe(1_796_134_897);
    const partial = decodePriceUpdateV2(build(0));
    expect(partial.fullyVerified).toBe(false);
    expect(partial.publishTime).toBe(1_796_134_897);
  });
});
