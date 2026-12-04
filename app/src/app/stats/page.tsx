"use client";
import { useEffect, useMemo, useState } from "react";
import { useMarkets, useWallet } from "@/components/providers";
import { ErrorNote, Eyebrow, PageHead, Skeleton, Stat } from "@/components/ui";
import { useNow } from "@/lib/hooks";
import { type Phase, filledOf, impliedYes, phaseOf } from "@/lib/markets";
import { pct } from "@/lib/format";
import { type ActivityStats, fetchActivity } from "@/lib/activity";
import { IS_MAINNET } from "@/lib/config";

export default function StatsPage() {
  const markets = useMarkets();
  const now = useNow();
  const wallet = useWallet();
  const all = useMemo(() => markets.data ?? [], [markets.data]);
  const count = (p: Phase[]) => all.filter((m) => now && p.includes(phaseOf(m, now))).length;
  const settled = all.filter((m) => m.strike.status !== 0);
  const oracle = settled.filter((m) => m.strike.status === 1);
  const yesWins = settled.filter((m) => m.strike.winningSide === 1).length;
  const fills = oracle.map((m) => filledOf(m) / m.strike.bucketCount);
  const avgFill = fills.length ? fills.reduce((a, b) => a + b, 0) / fills.length : null;
  const open = all.filter((m) => now && phaseOf(m, now) === "open");
  const avgImplied = open.length
    ? open.map((m) => impliedYes(m, now) ?? 0).reduce((a, b) => a + b, 0) / open.length
    : null;
  const days = new Set(all.map((m) => new Date(m.tradingEndTs * 1000).toISOString().slice(0, 10))).size;

  // On-chain activity: one batched read per market-list change (not per render).
  const pms = useMemo(() => all.map((m) => m.pm).filter((p) => p !== null), [all]);
  const pmKey = pms.map((p) => p.address.toBase58()).join(",");
  const [activity, setActivity] = useState<ActivityStats | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);

  useEffect(() => {
    if (!wallet.connection || !pmKey) return;
    let cancelled = false;
    fetchActivity(wallet.connection, pms)
      .then((a) => !cancelled && (setActivity(a), setActivityError(null)))
      .catch((e) => !cancelled && setActivityError((e as Error).message));
    return () => {
      cancelled = true;
    };
  }, [wallet.connection, pmKey, pms]);

  return (
    <div className="space-y-14">
      <PageHead eyebrow={IS_MAINNET ? "Stats · mainnet" : "Stats · devnet, test USDC"} title={<>Settlement record</>}>
        {IS_MAINNET ? "Computed in your browser from every StrikeMarket account on mainnet." : "Computed in your browser from every StrikeMarket account on devnet. Test money only."}
      </PageHead>
      {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}
      {markets.loading && !markets.data ? (
        <Skeleton className="h-40" />
      ) : (
        <>
          <section>
            <Eyebrow>Markets</Eyebrow>
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-8 border-y border-line py-7 md:grid-cols-4">
              <Stat label="Created" value={all.length} sub={`${days} daily series`} />
              <Stat label="Open" value={count(["open"])} accent />
              <Stat label="Observing / settling" value={count(["observing", "awaiting"])} />
              <Stat label="Settled" value={settled.length} />
            </div>
          </section>

          <section>
            <Eyebrow>Activity · on-chain</Eyebrow>
            {activityError ? (
              <div className="mt-4">
                <ErrorNote>Could not read activity: {activityError}</ErrorNote>
              </div>
            ) : null}
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-8 border-y border-line py-7 md:grid-cols-4">
              <Stat
                label="Liquidity locked"
                value={activity ? `${activity.liquidity.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—"}
                sub="USDC in pm-AMM vaults"
              />
              <Stat
                label="Open interest"
                value={activity ? `${activity.openInterest.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—"}
                sub="YES + NO tokens outstanding"
              />
              <Stat
                label="Creator fees"
                value={activity ? activity.fees.toFixed(4) : "—"}
                sub="USDC at the Strike PDA, 1% of the USDC leg"
              />
              <Stat
                label="Markets counted"
                value={activity ? activity.marketsCounted : "—"}
                sub="pm-AMM markets read in one batched call"
              />
            </div>
          </section>

          <section>
            <Eyebrow>Settlement quality</Eyebrow>
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-8 border-y border-line py-7 md:grid-cols-4">
              <Stat label="By oracle median" value={oracle.length} />
              <Stat label="Fallback settled" value={settled.length - oracle.length} sub="admin, after the window failed" />
              <Stat label="Avg buckets filled" value={pct(avgFill, 0)} sub="oracle-settled markets" />
              <Stat label="Resolved YES" value={settled.length ? pct(yesWins / settled.length, 0) : "—"} sub={`avg open YES ${pct(avgImplied)}`} />
            </div>
          </section>

          <p className="max-w-2xl text-[11px] leading-relaxed text-muted">
            Liquidity is the keeper&apos;s house money, not external LPs. Volume and unique-wallet counts need an
            indexer over swap transactions (claims burn the winning tokens, so current holders undercount traders);
            the repository ships <span className="num">scripts/metrics.cjs</span> for the on-chain subset.
          </p>
        </>
      )}
    </div>
  );
}