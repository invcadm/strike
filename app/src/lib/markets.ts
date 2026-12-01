import { PublicKey } from "@solana/web3.js";
import {
  ASSETS,
  type Asset,
  STATUS_FALLBACK_SETTLED,
  STATUS_SETTLED,
  filledCount,
  settlementRule,
} from "@strike/sdk";
import type { PmMarketState } from "./pm";
import { type Pool, poolAt, yesPrice } from "./quote";
import { type StrikeMarket, type StrikeMarketWithKey, assetForFeed, strikeUsd, windowEndTs } from "./strike";

export type Phase = "open" | "observing" | "awaiting" | "settled" | "fallback";

export interface MarketView {
  key: string;
  pmMarket: PublicKey;
  strikeAddress: PublicKey;
  strike: StrikeMarket;
  pm: PmMarketState | null;
  asset: Asset | null;
  strikeUsd: number;
  name: string;
  tradingEndTs: number;
  windowEndTs: number;
}

export function buildViews(strikes: StrikeMarketWithKey[], pms: Map<string, PmMarketState>): MarketView[] {
  return strikes
    .map(({ address, account }) => {
      const key = account.pmMarket.toBase58();
      const pm = pms.get(key) ?? null;
      const asset = assetForFeed(account.feedId);
      return {
        key,
        pmMarket: account.pmMarket,
        strikeAddress: address,
        strike: account,
        pm,
        asset,
        strikeUsd: strikeUsd(account),
        name: pm?.name || fallbackName(asset, account),
        tradingEndTs: account.tradingEndTs,
        windowEndTs: windowEndTs(account),
      };
    })
    .sort((a, b) => a.tradingEndTs - b.tradingEndTs || a.strikeUsd - b.strikeUsd);
}

function fallbackName(asset: Asset | null, m: StrikeMarket) {
  const op = m.direction === 0 ? "<" : ">";
  return `STRIKE ${asset ?? "?"}${op}${strikeUsd(m)}`;
}

export function phaseOf(v: MarketView, nowSecs: number): Phase {
  if (v.strike.status === STATUS_FALLBACK_SETTLED) return "fallback";
  if (v.strike.status === STATUS_SETTLED) return "settled";
  if (nowSecs < v.tradingEndTs) return "open";
  if (nowSecs < v.windowEndTs) return "observing";
  return "awaiting";
}

export const PHASE_LABEL: Record<Phase, string> = {
  open: "Trading",
  observing: "Observing",
  awaiting: "Settling",
  settled: "Settled",
  fallback: "Fallback settled",
};

export function isTradable(v: MarketView, nowSecs: number): boolean {
  return phaseOf(v, nowSecs) === "open" && !!v.pm && !v.pm.resolved && v.pm.lZero > 0 && v.pm.endTs > nowSecs;
}

export function poolOf(v: MarketView, nowSecs: number): Pool | null {
  if (!v.pm || v.pm.lZero <= 0) return null;
  return poolAt(v.pm.reserveYes, v.pm.reserveNo, v.pm.lZero, v.pm.endTs, v.pm.lastAccrualTs, nowSecs);
}

/** Current YES probability, or null if the pool has no liquidity / is gone. */
export function impliedYes(v: MarketView, nowSecs: number): number | null {
  const p = poolOf(v, nowSecs);
  return p ? yesPrice(p) : null;
}

export function strikeLabel(v: Pick<MarketView, "asset" | "strikeUsd">): string {
  const decimals = v.asset ? ASSETS[v.asset].decimals : 2;
  return v.strikeUsd.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function utcStamp(ts: number): string {
  const d = new Date(ts * 1000).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)} UTC`;
}

export function ruleText(v: MarketView): string {
  return settlementRule({
    asset: v.asset ?? "asset",
    direction: v.strike.direction,
    strike: strikeLabel(v),
    bucketSecs: v.strike.bucketSecs,
    bucketCount: v.strike.bucketCount,
    minFilled: v.strike.minFilled,
    tradingEndIso: utcStamp(v.strike.obsStartTs),
  });
}

export function filledOf(v: MarketView): number {
  return filledCount(v.strike.filledMask, v.strike.bucketCount);
}

/** 1 YES / 2 NO / 0 not yet: Strike's verdict, falling back to pm-AMM's resolution. */
export function winnerOf(v: MarketView): number {
  if (v.strike.status !== 0 && v.strike.winningSide) return v.strike.winningSide;
  return v.pm?.resolved ? v.pm.winningSide : 0;
}

/** For a long: a Below market pays if the close is under the strike, so pick the lowest strike >= liq price. */
export function suggestStrike<T extends Pick<MarketView, "strikeUsd">>(candidates: T[], liq: number): T | null {
  if (!Number.isFinite(liq) || liq <= 0) return null;
  return [...candidates].filter((m) => m.strikeUsd >= liq).sort((a, b) => a.strikeUsd - b.strikeUsd)[0] ?? null;
}
