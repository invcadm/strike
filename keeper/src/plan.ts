import type { PublicKey } from "@solana/web3.js";
import { bucketIndex, confOk, filledCount, isFilled, windowEnd, STATUS_OPEN, PriceUpdateV2 } from "@strike/sdk";
import type { StrikeMarketView } from "./chain";

export interface FeedSample {
  address: PublicKey;
  update: PriceUpdateV2;
}

export interface PlannedObservation {
  market: StrikeMarketView;
  bucket: number;
  source: PublicKey;
  publishTime: number;
  replaces: boolean;
}

/**
 * For each open market and each fully verified sample of its feed: record it when its
 * publish_time lands in a bucket that is empty or holds a later update.
 * At most one observation per (market, bucket): the earliest sample wins.
 */
export function planObservations(
  markets: StrikeMarketView[],
  samplesByFeed: Map<string, FeedSample[]>,
  maxConfBps: (m: StrikeMarketView) => number,
): PlannedObservation[] {
  const out = new Map<string, PlannedObservation>();
  for (const m of markets) {
    if (m.status !== STATUS_OPEN) continue;
    for (const s of samplesByFeed.get(m.feedId) ?? []) {
      const u = s.update;
      if (!u.fullyVerified || u.feedId !== m.feedId) continue;
      if (!confOk(u.price, u.conf, maxConfBps(m))) continue;
      const b = bucketIndex(m.obsStartTs, m.bucketSecs, m.bucketCount, u.publishTime);
      if (b === null) continue;
      const filled = isFilled(m.filledMask, b);
      if (filled && m.publishTimes[b] <= u.publishTime) continue;
      const key = `${m.address.toBase58()}:${b}`;
      const prev = out.get(key);
      if (prev && prev.publishTime <= u.publishTime) continue;
      out.set(key, { market: m, bucket: b, source: s.address, publishTime: u.publishTime, replaces: filled });
    }
  }
  return [...out.values()];
}

/** Markets whose observation window may still receive updates (with slack for late polls). */
export function inWindow(m: StrikeMarketView, now: number, slackSecs = 120): boolean {
  return (
    m.status === STATUS_OPEN &&
    now >= m.obsStartTs &&
    now < windowEnd(m.obsStartTs, m.bucketSecs, m.bucketCount) + slackSecs
  );
}

export interface SettlePlan {
  settle: StrikeMarketView[];
  starved: StrikeMarketView[];
  needsFallback: StrikeMarketView[];
}

export function planSettlements(markets: StrikeMarketView[], now: number): SettlePlan {
  const plan: SettlePlan = { settle: [], starved: [], needsFallback: [] };
  for (const m of markets) {
    if (m.status !== STATUS_OPEN) continue;
    const end = windowEnd(m.obsStartTs, m.bucketSecs, m.bucketCount);
    if (now < end + m.settleGraceSecs) continue;
    if (filledCount(m.filledMask, m.bucketCount) >= m.minFilled) plan.settle.push(m);
    else if (now >= end + m.fallbackDelaySecs) plan.needsFallback.push(m);
    else plan.starved.push(m);
  }
  return plan;
}
