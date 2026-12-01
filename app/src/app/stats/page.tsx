"use client";
import { useMarkets } from "@/components/providers";
import { ErrorNote, Eyebrow, PageHead, Skeleton, Stat } from "@/components/ui";
import { useNow } from "@/lib/hooks";
import { type Phase, filledOf, impliedYes, phaseOf } from "@/lib/markets";
import { pct } from "@/lib/format";

export default function StatsPage() {
  const markets = useMarkets();
  const now = useNow();
  const all = markets.data ?? [];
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

  return (
    <div className="space-y-10">
      <PageHead eyebrow="Stats · devnet, test USDC" title="Settlement record">
        Computed in your browser from every StrikeMarket account on devnet. Test money only.
      </PageHead>
      {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}
      {markets.loading && !markets.data ? (
        <Skeleton className="h-40" />
      ) : (
        <>
          <section className="space-y-4">
            <Eyebrow>Markets</Eyebrow>
            <div className="grid grid-cols-2 gap-6 border-y border-line py-6 md:grid-cols-4">
              <Stat label="Created" value={all.length} sub={`${days} daily series`} />
              <Stat label="Open" value={count(["open"])} accent />
              <Stat label="Observing / settling" value={count(["observing", "awaiting"])} />
              <Stat label="Settled" value={settled.length} />
            </div>
          </section>
          <section className="space-y-4">
            <Eyebrow>Settlement quality</Eyebrow>
            <div className="grid grid-cols-2 gap-6 border-y border-line py-6 md:grid-cols-4">
              <Stat label="By oracle median" value={oracle.length} />
              <Stat label="Fallback settled" value={settled.length - oracle.length} sub="admin, after the window failed" />
              <Stat label="Avg buckets filled" value={pct(avgFill, 0)} sub="oracle-settled markets" />
              <Stat label="Resolved YES" value={settled.length ? pct(yesWins / settled.length, 0) : "—"} sub={`avg open YES ${pct(avgImplied)}`} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
