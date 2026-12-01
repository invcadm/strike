import type { Asset, LadderEntry } from "@strike/sdk";
import { buildLadder, DIRECTION_BELOW } from "@strike/sdk";
import type { Series } from "./env";

const HOUR = 3600;

/** Next `hourUtc:00` that is at least `minLeadSecs` away. */
export function nextDailyExpiry(nowTs: number, hourUtc: number, minLeadSecs = HOUR): number {
  const d = new Date(nowTs * 1000);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hourUtc) / 1000;
  while (t < nowTs + minLeadSecs) t += 24 * HOUR;
  return t;
}

/** Fast series: expiries on a grid of `durationSecs`, at least `durationSecs` ahead. */
export function nextFastExpiry(nowTs: number, durationSecs: number): number {
  return Math.ceil((nowTs + durationSecs) / durationSecs) * durationSecs;
}

export function plannedExpiry(series: Series, nowTs: number, hourUtc: number, fastSecs: number): number {
  return series === "daily" ? nextDailyExpiry(nowTs, hourUtc) : nextFastExpiry(nowTs, fastSecs);
}

export function planLadder(series: Series, asset: Asset, spot: number, nowTs: number, endTs: number): LadderEntry[] {
  if (series === "daily") {
    return buildLadder({ asset, spot, nowTs, tradingEndTs: endTs });
  }
  // Fast series: ~10 minute markets, strikes a few bps under spot so odds are tradeable.
  return buildLadder({
    asset,
    spot,
    nowTs,
    tradingEndTs: endTs,
    offsets: [0.0005, 0.0015],
    directions: [DIRECTION_BELOW],
    tick: asset === "SOL" ? 0.01 : 1,
    minFairP: 0.02,
    maxFairP: 0.6,
    salt: "fast-v1",
  });
}
