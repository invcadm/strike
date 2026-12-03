import { Connection, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import {
  ASSETS,
  type Asset,
  STRIKE_PROGRAM_ID,
  bytesToHex,
  fromFixedRaw,
  strikeMarketPda,
} from "@strike/sdk";

/** sha256("account:StrikeMarket")[0..8] */
export const STRIKE_MARKET_DISCRIMINATOR = Uint8Array.from([109, 109, 58, 228, 193, 219, 99, 7]);
export const MAX_BUCKETS = 60;
/** 8-byte discriminator + Borsh body. */
export const STRIKE_MARKET_SIZE = 8 + 1113;

export interface StrikeMarket {
  pmMarket: PublicKey;
  marketId: bigint;
  feedId: string;
  strikePrice: bigint;
  strikeExpo: number;
  direction: number;
  mode: number;
  tradingEndTs: number;
  obsStartTs: number;
  bucketSecs: number;
  bucketCount: number;
  minFilled: number;
  maxConfBps: number;
  settleGraceSecs: number;
  fallbackDelaySecs: number;
  prices: bigint[];
  publishTimes: number[];
  filledMask: bigint;
  status: number;
  settlePrice: bigint;
  winningSide: number;
  createdAt: number;
  settledAt: number;
  bump: number;
}

export interface StrikeMarketWithKey {
  address: PublicKey;
  account: StrikeMarket;
}

export function hasStrikeDiscriminator(data: Uint8Array): boolean {
  if (data.length < 8) return false;
  for (let i = 0; i < 8; i++) if (data[i] !== STRIKE_MARKET_DISCRIMINATOR[i]) return false;
  return true;
}

export function decodeStrikeMarket(data: Uint8Array): StrikeMarket {
  if (!hasStrikeDiscriminator(data)) throw new Error("not a StrikeMarket account");
  if (data.length < STRIKE_MARKET_SIZE) throw new Error(`StrikeMarket too short: ${data.length}`);
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8;
  const pubkey = () => {
    const k = new PublicKey(data.subarray(o, o + 32));
    o += 32;
    return k;
  };
  const u8 = () => data[o++];
  const u16 = () => {
    const v = dv.getUint16(o, true);
    o += 2;
    return v;
  };
  const u32 = () => {
    const v = dv.getUint32(o, true);
    o += 4;
    return v;
  };
  const i32 = () => {
    const v = dv.getInt32(o, true);
    o += 4;
    return v;
  };
  const u64 = () => {
    const v = dv.getBigUint64(o, true);
    o += 8;
    return v;
  };
  const i64 = () => {
    const v = dv.getBigInt64(o, true);
    o += 8;
    return v;
  };

  const pmMarket = pubkey();
  const marketId = u64();
  const feedId = bytesToHex(data.subarray(o, o + 32));
  o += 32;
  const strikePrice = i64();
  const strikeExpo = i32();
  const direction = u8();
  const mode = u8();
  const tradingEndTs = Number(i64());
  const obsStartTs = Number(i64());
  const bucketSecs = u32();
  const bucketCount = u8();
  const minFilled = u8();
  const maxConfBps = u16();
  const settleGraceSecs = u32();
  const fallbackDelaySecs = u32();
  const prices: bigint[] = [];
  for (let i = 0; i < MAX_BUCKETS; i++) prices.push(i64());
  const publishTimes: number[] = [];
  for (let i = 0; i < MAX_BUCKETS; i++) publishTimes.push(Number(i64()));
  const filledMask = u64();
  const status = u8();
  const settlePrice = i64();
  const winningSide = u8();
  const createdAt = Number(i64());
  const settledAt = Number(i64());
  const bump = u8();

  return {
    pmMarket,
    marketId,
    feedId,
    strikePrice,
    strikeExpo,
    direction,
    mode,
    tradingEndTs,
    obsStartTs,
    bucketSecs,
    bucketCount,
    minFilled,
    maxConfBps,
    settleGraceSecs,
    fallbackDelaySecs,
    prices,
    publishTimes,
    filledMask,
    status,
    settlePrice,
    winningSide,
    createdAt,
    settledAt,
    bump,
  };
}

export async function fetchStrikeMarkets(
  connection: Connection,
  programId: PublicKey = STRIKE_PROGRAM_ID,
): Promise<StrikeMarketWithKey[]> {
  // On a fresh mainnet switch the program may not be deployed yet. Treat a
  // missing program as "no markets" instead of surfacing an RPC error.
  const accounts = await connection
    .getProgramAccounts(programId, {
      filters: [{ memcmp: { offset: 0, bytes: bs58.encode(STRIKE_MARKET_DISCRIMINATOR) } }],
    })
    .catch(async (e) => {
      const info = await connection.getAccountInfo(programId).catch(() => null);
      if (!info) return [];
      throw e;
    });
  const out: StrikeMarketWithKey[] = [];
  for (const { pubkey, account } of accounts) {
    try {
      out.push({ address: pubkey, account: decodeStrikeMarket(account.data) });
    } catch {
      // skip accounts from an older layout
    }
  }
  return out;
}

/** Fetch the StrikeMarket that settles a given pm-AMM market (null if none). */
export async function fetchStrikeMarketFor(
  connection: Connection,
  pmMarket: PublicKey,
): Promise<StrikeMarketWithKey | null> {
  const address = strikeMarketPda(pmMarket);
  const info = await connection.getAccountInfo(address);
  if (!info || !hasStrikeDiscriminator(info.data)) return null;
  return { address, account: decodeStrikeMarket(info.data) };
}

export function assetForFeed(feedId: string): Asset | null {
  const id = feedId.toLowerCase();
  for (const a of Object.values(ASSETS)) if (a.feedId === id) return a.symbol;
  return null;
}

export function strikeUsd(m: Pick<StrikeMarket, "strikePrice" | "strikeExpo">): number {
  return fromFixedRaw(m.strikePrice, m.strikeExpo);
}

export function windowEndTs(m: Pick<StrikeMarket, "obsStartTs" | "bucketSecs" | "bucketCount">): number {
  return m.obsStartTs + m.bucketSecs * m.bucketCount;
}
