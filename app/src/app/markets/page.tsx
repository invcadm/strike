"use client";
import Link from "next/link";
import { MarketCard, NO_MARKETS } from "@/components/market-card";
import { useMarkets } from "@/components/providers";
import { PhaseBadge } from "@/components/bits";
import { Empty, ErrorNote, Eyebrow, PageHead, Skeleton } from "@/components/ui";
import { useNow } from "@/lib/hooks";
import { phaseOf, strikeLabel, utcStamp, winnerOf } from "@/lib/markets";
import { usd } from "@/lib/format";
import { fromFixedRaw } from "@strike/sdk";

export default function MarketsPage() {
  const markets = useMarkets();
  const now = useNow();
  const all = markets.data ?? [];
  const live = all.filter((m) => now && ["open", "observing", "awaiting"].includes(phaseOf(m, now)));
  const settled = all
    .filter((m) => now && ["settled", "fallback"].includes(phaseOf(m, now)))
    .sort((a, b) => b.strike.settledAt - a.strike.settledAt)
    .slice(0, 20);

  return (
    <div className="space-y-14">
      <PageHead eyebrow="Markets" title="Daily strikes">
        Each market resolves YES if the settlement median of Pyth prices is past its strike at the close. Prices are
        live pm-AMM odds, refreshed every 15 seconds.
      </PageHead>

      {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}

      <section className="space-y-4">
        <Eyebrow>Open and settling</Eyebrow>
        {markets.loading && !markets.data ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        ) : live.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((m) => (
              <MarketCard key={m.key} m={m} />
            ))}
          </div>
        ) : markets.data ? (
          <Empty title="No open markets">{NO_MARKETS}.</Empty>
        ) : null}
      </section>

      {settled.length ? (
        <section className="space-y-4">
          <Eyebrow>Recently settled</Eyebrow>
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  {["Market", "Strike", "Median", "Result", "Settled", ""].map((h) => (
                    <th key={h} className="eyebrow px-3 py-2 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {settled.map((m) => {
                  const w = winnerOf(m);
                  return (
                    <tr key={m.key}>
                      <td className="px-3 py-2.5">
                        <span className="num">{m.asset} {m.strike.direction === 0 ? "<" : ">"}</span>
                      </td>
                      <td className="num px-3 py-2.5">${strikeLabel(m)}</td>
                      <td className="num px-3 py-2.5">
                        {m.strike.settlePrice ? usd(fromFixedRaw(m.strike.settlePrice, m.strike.strikeExpo)) : "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="num mr-2 text-amber">{w === 1 ? "YES" : w === 2 ? "NO" : "—"}</span>
                        <PhaseBadge phase={phaseOf(m, now)} />
                      </td>
                      <td className="num px-3 py-2.5 text-muted">{m.strike.settledAt ? utcStamp(m.strike.settledAt) : "—"}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Link href={`/proof/${m.key}`} className="text-xs text-muted underline underline-offset-4 hover:text-amber">
                          Proof
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
