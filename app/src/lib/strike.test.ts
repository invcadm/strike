import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha256";
import { ASSETS, hexToBytes } from "@strike/sdk";
import {
  MAX_BUCKETS,
  STRIKE_MARKET_DISCRIMINATOR,
  STRIKE_MARKET_SIZE,
  assetForFeed,
  decodeStrikeMarket,
  strikeUsd,
  windowEndTs,
} from "./strike";

/** Minimal little-endian Borsh writer, independent of the decoder under test. */
class W {
  bytes: number[] = [];
  raw(b: Uint8Array | number[]) {
    this.bytes.push(...b);
  }
  int(v: bigint, size: number, signed = false) {
    const b = new Uint8Array(size);
    const dv = new DataView(b.buffer);
    if (size === 1) dv.setUint8(0, Number(v));
    else if (size === 2) dv.setUint16(0, Number(v), true);
    else if (size === 4) {
      if (signed) dv.setInt32(0, Number(v), true);
      else dv.setUint32(0, Number(v), true);
    } else if (signed) dv.setBigInt64(0, v, true);
    else dv.setBigUint64(0, v, true);
    this.raw(b);
  }
}

function sample() {
  const pm = Keypair.generate().publicKey;
  const prices = Array.from({ length: MAX_BUCKETS }, (_, i) => (i < 15 ? 13_000_000_000n + BigInt(i) * 1000n : 0n));
  const pts = Array.from({ length: MAX_BUCKETS }, (_, i) => (i < 15 ? 1_780_000_000 + i * 120 + 3 : 0));
  const mask = (1n << 15n) - 1n - (1n << 4n); // bucket 4 empty
  const w = new W();
  w.raw(STRIKE_MARKET_DISCRIMINATOR);
  w.raw(pm.toBytes());
  w.int(18_446_744_073_709_551_000n, 8); // market_id near u64 max
  w.raw(hexToBytes(ASSETS.SOL.feedId));
  w.int(11_800_000_000n, 8, true); // strike 118.00 @ -8
  w.int(-8n, 4, true);
  w.int(0n, 1); // direction Below
  w.int(0n, 1); // mode
  w.int(1_780_000_000n, 8, true); // trading_end_ts
  w.int(1_780_000_000n, 8, true); // obs_start_ts
  w.int(120n, 4);
  w.int(15n, 1);
  w.int(12n, 1);
  w.int(200n, 2);
  w.int(600n, 4);
  w.int(86_400n, 4);
  for (const p of prices) w.int(p, 8, true);
  for (const t of pts) w.int(BigInt(t), 8, true);
  w.int(mask, 8);
  w.int(1n, 1); // status Settled
  w.int(13_000_007_000n, 8, true);
  w.int(2n, 1); // NO
  w.int(1_779_990_000n, 8, true);
  w.int(1_780_002_000n, 8, true);
  w.int(254n, 1);
  return { data: Uint8Array.from(w.bytes), pm, prices, pts, mask };
}

describe("StrikeMarket decoder", () => {
  it("discriminator is sha256('account:StrikeMarket')[0..8]", () => {
    const h = sha256(new TextEncoder().encode("account:StrikeMarket")).slice(0, 8);
    expect(Array.from(h)).toEqual(Array.from(STRIKE_MARKET_DISCRIMINATOR));
  });

  it("decodes every field in order", () => {
    const { data, pm, prices, pts, mask } = sample();
    expect(data.length).toBe(STRIKE_MARKET_SIZE);
    const m = decodeStrikeMarket(data);
    expect(m.pmMarket.equals(pm)).toBe(true);
    expect(m.marketId).toBe(18_446_744_073_709_551_000n);
    expect(m.feedId).toBe(ASSETS.SOL.feedId);
    expect(m.strikePrice).toBe(11_800_000_000n);
    expect(m.strikeExpo).toBe(-8);
    expect(m.direction).toBe(0);
    expect(m.mode).toBe(0);
    expect(m.tradingEndTs).toBe(1_780_000_000);
    expect(m.obsStartTs).toBe(1_780_000_000);
    expect(m.bucketSecs).toBe(120);
    expect(m.bucketCount).toBe(15);
    expect(m.minFilled).toBe(12);
    expect(m.maxConfBps).toBe(200);
    expect(m.settleGraceSecs).toBe(600);
    expect(m.fallbackDelaySecs).toBe(86_400);
    expect(m.prices).toEqual(prices);
    expect(m.publishTimes).toEqual(pts);
    expect(m.filledMask).toBe(mask);
    expect(m.status).toBe(1);
    expect(m.settlePrice).toBe(13_000_007_000n);
    expect(m.winningSide).toBe(2);
    expect(m.createdAt).toBe(1_779_990_000);
    expect(m.settledAt).toBe(1_780_002_000);
    expect(m.bump).toBe(254);
  });

  it("derived helpers", () => {
    const m = decodeStrikeMarket(sample().data);
    expect(strikeUsd(m)).toBeCloseTo(118, 8);
    expect(windowEndTs(m)).toBe(1_780_000_000 + 1800);
    expect(assetForFeed(m.feedId)).toBe("SOL");
  });

  it("decodes from a subarray with a non-zero byteOffset", () => {
    const { data } = sample();
    const padded = new Uint8Array(data.length + 5);
    padded.set(data, 5);
    expect(decodeStrikeMarket(padded.subarray(5)).bump).toBe(254);
  });

  it("rejects other accounts", () => {
    const { data } = sample();
    data[0] ^= 1;
    expect(() => decodeStrikeMarket(data)).toThrow(/not a StrikeMarket/);
  });
});
