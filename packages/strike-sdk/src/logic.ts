/** TS mirror of programs/strike/src/logic.rs, used by the keeper, app and proof page. */

export function bucketIndex(obsStart: number, bucketSecs: number, bucketCount: number, publishTime: number): number | null {
  if (bucketSecs <= 0 || publishTime < obsStart) return null;
  const idx = Math.floor((publishTime - obsStart) / bucketSecs);
  return idx < bucketCount ? idx : null;
}

export function bucketRange(obsStart: number, bucketSecs: number, b: number): [number, number] {
  const start = obsStart + b * bucketSecs;
  return [start, start + bucketSecs];
}

export function windowEnd(obsStart: number, bucketSecs: number, bucketCount: number): number {
  return obsStart + bucketSecs * bucketCount;
}

export function confOk(price: bigint, conf: bigint, maxConfBps: number): boolean {
  if (price <= 0n) return false;
  return conf * 10_000n <= price * BigInt(maxConfBps);
}

export function isFilled(mask: bigint, b: number): boolean {
  return (mask >> BigInt(b)) & 1n ? true : false;
}

export function filledCount(mask: bigint, bucketCount: number): number {
  let n = 0;
  for (let i = 0; i < bucketCount; i++) if (isFilled(mask, i)) n++;
  return n;
}

export function lowerMedian(prices: bigint[], mask: bigint, bucketCount: number): bigint | null {
  const vals: bigint[] = [];
  for (let i = 0; i < bucketCount; i++) if (isFilled(mask, i)) vals.push(prices[i]);
  if (vals.length === 0) return null;
  vals.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return vals[Math.floor((vals.length - 1) / 2)];
}

/** 1 = YES, 2 = NO. Ties settle NO. */
export function verdict(direction: number, median: bigint, strike: bigint): 1 | 2 {
  const yes = direction === 0 ? median < strike : direction === 1 ? median > strike : false;
  return yes ? 1 : 2;
}

/** Human-readable settlement rule shown next to every buy button and on the proof page. */
export function settlementRule(p: {
  asset: string;
  direction: number;
  strike: string;
  bucketSecs: number;
  bucketCount: number;
  minFilled: number;
  tradingEndIso: string;
}): string {
  const mins = (p.bucketSecs * p.bucketCount) / 60;
  const cmp = p.direction === 0 ? "below" : "above";
  return (
    `Resolves YES if the median Pyth ${p.asset}/USD price over the ${mins} minutes after ` +
    `${p.tradingEndIso} (${p.bucketCount} buckets of ${p.bucketSecs}s, earliest update per bucket, ` +
    `at least ${p.minFilled} buckets) is strictly ${cmp} $${p.strike}. Otherwise NO (ties settle NO).`
  );
}
