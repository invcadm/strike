import { sha256 } from "@noble/hashes/sha256";
import { ASSETS, Asset, DIRECTION_ABOVE, DIRECTION_BELOW, Direction } from "./constants";
import { clampBps, fairProbability, roundToTick } from "./pricing";

export const DEFAULT_BELOW_OFFSETS = [0.03, 0.05, 0.08, 0.12];
export const MIN_FAIR_P = 0.02;
export const MAX_FAIR_P = 0.5;

export interface LadderEntry {
  asset: Asset;
  direction: Direction;
  strike: number;
  /** Strike as a Pyth fixed-point integer at the asset's exponent. */
  strikeRaw: bigint;
  strikeExpo: number;
  fairP: number;
  initialPriceBps: number;
  tradingEndTs: number;
  name: string;
  marketId: bigint;
}

export function toFixedRaw(x: number, expo: number): bigint {
  // expo is negative for USD feeds (e.g. -8); go through a string to avoid float drift
  const decimals = -expo;
  const [int, frac = ""] = x.toFixed(decimals).split(".");
  return BigInt(int + frac.padEnd(decimals, "0"));
}

export function fromFixedRaw(raw: bigint | number, expo: number): number {
  return Number(raw) * 10 ** expo;
}

function fmtUtc(endTs: number): string {
  const d = new Date(endTs * 1000).toISOString(); // 2026-12-04T20:00:00.000Z
  return `${d.slice(0, 10)} ${d.slice(11, 16)}Z`;
}

/** e.g. `STRIKE SOL<118.00 2026-12-04 20:00Z` (always <= 64 bytes). */
export function marketName(asset: Asset, direction: Direction, strike: number, endTs: number): string {
  const op = direction === DIRECTION_BELOW ? "<" : ">";
  const s = strike.toFixed(ASSETS[asset].decimals);
  const name = `STRIKE ${asset}${op}${s} ${fmtUtc(endTs)}`;
  if (new TextEncoder().encode(name).length > 64) throw new Error(`name too long: ${name}`);
  return name;
}

/**
 * Deterministic pm-AMM market id for a Strike market. Re-running the keeper derives the
 * same id, so creation is idempotent (the StrikeMarket PDA already exists).
 */
export function deriveMarketId(
  asset: Asset,
  direction: Direction,
  strikeRaw: bigint,
  endTs: number,
  salt = "v1",
): bigint {
  const h = sha256(new TextEncoder().encode(`strike:${salt}:${asset}:${direction}:${strikeRaw}:${endTs}`));
  let id = 0n;
  for (let i = 7; i >= 0; i--) id = (id << 8n) | BigInt(h[i]);
  return id;
}

export interface LadderParams {
  asset: Asset;
  spot: number;
  nowTs: number;
  tradingEndTs: number;
  offsets?: number[];
  directions?: Direction[];
  sigma?: number;
  salt?: string;
  tick?: number;
  minFairP?: number;
  maxFairP?: number;
}

/**
 * Strikes at spot*(1-k) for Below and spot*(1+k) for Above, rounded to the asset tick.
 * Skips strikes whose fair probability is outside [2%, 50%].
 */
export function buildLadder(p: LadderParams): LadderEntry[] {
  const cfg = ASSETS[p.asset];
  const offsets = p.offsets ?? DEFAULT_BELOW_OFFSETS;
  const directions = p.directions ?? [DIRECTION_BELOW];
  const sigma = p.sigma ?? cfg.sigma;
  const secs = p.tradingEndTs - p.nowTs;
  const out: LadderEntry[] = [];
  const seen = new Set<string>();
  for (const direction of directions) {
    for (const k of offsets) {
      const raw = direction === DIRECTION_BELOW ? p.spot * (1 - k) : p.spot * (1 + k);
      const strike = roundToTick(raw, p.tick ?? cfg.tick);
      const key = `${direction}:${strike}`;
      if (strike <= 0 || seen.has(key)) continue;
      seen.add(key);
      const fairP = fairProbability(p.spot, strike, sigma, secs, direction);
      if (fairP < (p.minFairP ?? MIN_FAIR_P) || fairP > (p.maxFairP ?? MAX_FAIR_P)) continue;
      const strikeRaw = toFixedRaw(strike, cfg.expo);
      out.push({
        asset: p.asset,
        direction,
        strike,
        strikeRaw,
        strikeExpo: cfg.expo,
        fairP,
        initialPriceBps: clampBps(fairP),
        tradingEndTs: p.tradingEndTs,
        name: marketName(p.asset, direction, strike, p.tradingEndTs),
        marketId: deriveMarketId(p.asset, direction, strikeRaw, p.tradingEndTs, p.salt),
      });
    }
  }
  return out;
}

export { DIRECTION_ABOVE, DIRECTION_BELOW };
