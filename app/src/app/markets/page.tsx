"use client";
import Link from "next/link";
import { PhaseBadge } from "@/components/bits";
import { MarketRow, NO_MARKETS } from "@/components/market-card";
import { useMarkets } from "@/components/providers";
import { Empty, ErrorNote, Eyebrow, PageHead, SectionHead, Skeleton } from "@/components/ui";
import { usd } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { phaseOf, strikeLabel, utcStamp, winnerOf } from "@/lib/markets";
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
    <div className="space-y-16">
      <PageHead eyebrow="Markets" title={<>Daily strikes</>}>
        Each market resolves YES if the settlement median of Pyth prices is past its strike at the close. Prices are
        live pm-AMM odds, refreshed every 15 seconds.
      </PageHead>

      {markets.error && !markets.data ? <ErrorNote>Could not load markets: {markets.error}</ErrorNote> : null}

      <section>
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <Eyebrow>Open and settling</Eyebrow>
            <p className="mt-1.5 text-[13px] text-muted">Executable odds, not a promise of a fill.</p>
          </div>
          <span className="num text-[11px] uppercase tracking-[0.12em] text-muted">{live.length} live</span>
        </div>

        {markets.loading && !markets.data ? (
          <Skeleton className="h-64" />
        ) : live.length ? (
          <div className="border-b border-line">
            {live.map((m) => (
              <MarketRow key={m.key} m={m} />
            ))}
          </div>
        ) : markets.data ? (
          <Empty title="No open markets">{NO_MARKETS}.</Empty>
        ) : null}
      </section>

      {settled.length ? (
        <section>
          <SectionHead eyebrow="History" title="Recently settled">
            Every row links to the proof page: buckets, median, verdict and pm-AMM&apos;s own result side by side.
          </SectionHead>

          <div className="hidden md:block">
            <table className="table min-w-[720px]">
              <thead>
                <tr>
                  <th>Market</th>
                  <th className="num">Strike</th>
                  <th className="num">Median</th>
                  <th>Result</th>
                  <th className="num">Settled</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {settled.map((m) => {
                  const w = winnerOf(m);
                  return (
                    <tr key={m.key}>
                      <td>
                        <span className="num">
                          {m.asset} {m.strike.direction === 0 ? "<" : ">"}
                        </span>
                        <div className="num mt-0.5 truncate text-[11px] text-dim">{m.name}</div>
                      </td>
                      <td className="num">${strikeLabel(m)}</td>
                      <td className="num">
                        {m.strike.settlePrice ? usd(fromFixedRaw(m.strike.settlePrice, m.strike.strikeExpo)) : "—"}
                      </td>
                      <td>
                        <span className="num mr-2 text-fg">{w === 1 ? "YES" : w === 2 ? "NO" : "—"}</span>
                        <PhaseBadge phase={phaseOf(m, now)} />
                      </td>
                      <td className="num text-muted">{m.strike.settledAt ? utcStamp(m.strike.settledAt) : "—"}</td>
                      <td className="text-right">
                        <Link href={`/proof/${m.key}`} className="text-[11px] text-muted underline underline-offset-4 hover:text-fg">
                          Proof
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="border-b border-line md:hidden">
            {settled.map((m) => {
              const w = winnerOf(m);
              return (
                <li key={m.key} className="border-t border-line py-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="num text-[15px]">
                        {m.asset} {m.strike.direction === 0 ? "<" : ">"} ${strikeLabel(m)}
                      </p>
                      <p className="num mt-1 truncate text-[10px] text-dim">{m.name}</p>
                    </div>
                    <span className="num shrink-0 text-[15px]">{w === 1 ? "YES" : w === 2 ? "NO" : "—"}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-4">
                    <p className="num text-[11px] text-muted">
                      median {m.strike.settlePrice ? usd(fromFixedRaw(m.strike.settlePrice, m.strike.strikeExpo)) : "—"}
                    </p>
                    <Link href={`/proof/${m.key}`} className="text-[11px] text-muted underline underline-offset-4">
                      Proof →
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
